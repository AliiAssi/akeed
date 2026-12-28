#!/usr/bin/env python3
"""Akeed: test how well a model reads the invoices, and how often it is wrong without saying so.

Run from the ai/ folder:
    uv run python evaluation/evaluate.py run gemini --data akeed_practice   # practice first
    uv run python evaluation/evaluate.py run gemini                         # the real 100
    uv run python evaluation/evaluate.py report                             # the page 6 table

It uses the app's own prompts, model client, reader and flag rule, so it tests what we ship.
Every reply is saved, so stopping and starting again never repeats a call. Results are kept in a
folder named after the prompts: change a prompt and you start from zero, never from old replies.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import logging
import pathlib
import re
import statistics
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from app.application.dtos.invoice_dto import InvoiceDTO
from app.application.dtos.vision_dto import ImageDTO, VisionReplyDTO
from app.application.iservices.llm.ivision_client import IVisionClient
from app.application.services.llm.providers import build_vision_client
from app.application.services.llm.resilient_client import ResilientVisionClient
from app.application.services.reading.flag_rule import SINGLE_PARTS, find_flags, same
from app.application.services.reading.image import prepare_image
from app.application.services.reading.parser import (
    LINE_NUMBERS,
    TOTALS,
    parse_invoice,
    parse_reply,
    plain,
)
from app.core.config import Settings
from app.core.exceptions import DailyLimitError, VisionUnavailableError
from app.core.prompts import load_prompts

# name: (provider, model, calls per minute). Free limits change: check yours.
MODELS = {
    "gemini": ("gemini", "gemini-3.8-flash", 8),
    "gemini-lite": ("gemini", "gemini-3.5-flash-lite", 10),
    "groq": ("groq", "qwen/qwen3.8-27b", 2),
    "gemma": ("openrouter", "google/gemma-4-31b-it:free", 10),
}
_LIBRARY = load_prompts()
PROMPTS = {"a": _LIBRARY.first_read(), "b": _LIBRARY.check_read()}
PROMPTS_ID = hashlib.sha256("\0".join(PROMPTS.values()).encode()).hexdigest()[:8]


# ---------- calling the model ----------
class PacedClient(IVisionClient):
    """Keeps calls under the per-minute limit."""

    def __init__(self, inner: IVisionClient, per_minute: float) -> None:
        self.name = inner.name
        self._inner, self._gap, self._next = inner, 60 / per_minute, 0.0

    async def ask(self, prompt: str, image: ImageDTO) -> VisionReplyDTO:
        now = time.monotonic()
        at = max(now, self._next)
        self._next = at + self._gap
        await asyncio.sleep(at - now)
        return await self._inner.ask(prompt, image)

    async def aclose(self) -> None:
        await self._inner.aclose()


def load_answers(data: pathlib.Path) -> list[dict]:
    lines = (data / "answers.jsonl").read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines]


async def run(args: argparse.Namespace, client: IVisionClient | None = None) -> None:
    provider, model, per_minute = MODELS[args.model]
    data = find_data(args.data)
    folder = pathlib.Path(args.results) / PROMPTS_ID / data.name / args.model
    folder.mkdir(parents=True, exist_ok=True)
    jobs = [
        (answer, p)
        for answer in load_answers(data)[: args.limit]
        for p in PROMPTS
        if not (folder / f"{answer['id']}_{p}.json").exists()
    ]
    print(f"{args.model}: {len(jobs)} calls to make (prompts {PROMPTS_ID})", flush=True)

    if client is None:
        settings = Settings(INTERNAL_API_KEY="not-used-by-the-evaluation")
        client = build_vision_client(settings, provider, model)
        client = PacedClient(client, per_minute)
        client = ResilientVisionClient(client, attempts=6, first_wait=5, max_wait=300)
    at_once, stop, done = asyncio.Semaphore(4), "", 0

    async def one(answer: dict, p: str) -> None:
        nonlocal stop, done
        async with at_once:
            if stop:
                return
            image = await asyncio.to_thread(prepare_image, (data / answer["image"]).read_bytes())
            try:
                reply = await client.ask(PROMPTS[p], image)
            except DailyLimitError as exc:
                stop = stop or f"Daily limit reached. Run the same command again tomorrow.\n  {exc}"
                return
            except VisionUnavailableError as exc:
                if not exc.retryable:
                    stop = stop or f"Stopped: {exc}"
                else:
                    print(f"  one call failed, run again to retry it: {exc}")
                return
            saved = {
                "text": reply.text,
                "seconds": reply.seconds,
                "finish": reply.finish,
                "prompt_tokens": reply.prompt_tokens,
                "total_tokens": reply.total_tokens,
                "model": reply.model,
                "when": time.strftime("%Y-%m-%d"),
            }
            path = folder / f"{answer['id']}_{p}.json"
            path.write_text(json.dumps(saved, ensure_ascii=False), encoding="utf-8")
            done += 1
            if done % 20 == 0:
                print(f"  {done} done", flush=True)

    await asyncio.gather(*(one(*job) for job in jobs))
    await client.aclose()
    print(f"{done} new replies saved in {folder}")
    if stop:
        raise SystemExit(stop)


# ---------- scoring ----------
def mistakes(a: InvoiceDTO, truth: InvoiceDTO) -> dict[str, list[str]]:
    """{part: what is wrong} for every checked value in read A."""

    def wrong(label: str, key: str, got: object, right: object) -> list[str]:
        return [] if same(key, got, right) else [f"{label}: read {got!r}, should be {right!r}"]

    bad = {k: wrong(k, k, getattr(a, k), getattr(truth, k)) for k in SINGLE_PARTS}
    bad["totals"] = [w for k in TOTALS for w in wrong(k, k, getattr(a, k), getattr(truth, k))]
    if len(a.lines) != len(truth.lines):
        bad["line list"] = [f"read {len(a.lines)} lines, should be {len(truth.lines)}"]
    else:
        for i, (line, right) in enumerate(zip(a.lines, truth.lines, strict=True), 1):
            bad[f"line {i}"] = [
                w
                for k in LINE_NUMBERS
                for w in wrong(f"line {i} {k}", k, getattr(line, k), getattr(right, k))
            ]
    return {part: what for part, what in bad.items() if what}


def questions(a: InvoiceDTO, b: InvoiceDTO, asks: set[str], bad: dict) -> set[str]:
    """What the person is really asked. One wrong line total also breaks the sum of the lines, so
    'line 2' + 'line list' is one question. Not merged if rows are missing. Only for counting."""
    others = any(k == "totals" or re.fullmatch(r"line \d+", k) for k in asks)
    same_rows = len(a.lines) == len(b.lines) and "line list" not in bad
    return asks - {"line list"} if others and same_rows else asks


def score(folder: pathlib.Path, answers: list[dict]) -> list[dict]:
    rows = []
    for key in answers:
        files = [folder / f"{key['id']}_{p}.json" for p in PROMPTS]
        if not all(f.exists() for f in files):
            continue
        saved = [json.loads(f.read_text(encoding="utf-8")) for f in files]
        a, b = (parse_reply(s["text"]) for s in saved)
        truth = parse_invoice({"total_lbp": 0, **key})  # no test invoice shows a lira total
        if key.get("currency") and truth.currency is None:
            raise SystemExit(f"parser.py does not know the currency {key['currency']}")
        if a is None or b is None:  # Akeed would say "I couldn't read this one"
            bad, asks, asked = {"everything": ["reply was not usable"]}, {"everything"}, {"all"}
        else:
            bad, asks = mistakes(a, truth), set(find_flags(a, b))
            asked = questions(a, b, asks, bad)
        names = a is not None and [plain(x.description) for x in a.lines]
        rows.append(
            {
                "id": key["id"],
                "digits": key["digits"],
                "bad": bad,
                "asks": asks,
                "asked": asked,
                "silent": {k: v for k, v in bad.items() if k not in asks},
                "names": names == [plain(x.description) for x in truth.lines],
                "seconds": sum(s["seconds"] for s in saved),
                "tokens": sum(s["total_tokens"] for s in saved),
                "model": saved[0]["model"],
                "when": max(s["when"] for s in saved),
            }
        )
    return rows


def report(args: argparse.Namespace) -> str:
    data = find_data(args.data)
    answers = load_answers(data)
    base = pathlib.Path(args.results) / PROMPTS_ID / data.name
    folders = sorted(f for f in base.iterdir() if f.is_dir()) if base.exists() else []
    results = {f.name: score(f, answers) for f in folders}
    missing = {m: len(answers) - len(r) for m, r in results.items() if len(r) < len(answers)}
    results = {m: r for m, r in results.items() if r}
    if not results:
        raise SystemExit(f"No results yet for prompts {PROMPTS_ID}. Use the run command first.")

    def share(test, rows: list[dict]) -> str:
        return f"{sum(bool(test(r)) for r in rows)} of {len(rows)}"

    def right(*parts: str):
        return lambda r: not {"everything", *parts} & set(r["bad"])

    def numbers(parts) -> set[str]:  # the supplier is a name, so it has its own rows
        return set(parts) - {"supplier"}

    def total_ok(r: dict) -> bool:
        wrong = r["bad"].get("totals", [])
        return "everything" not in r["bad"] and not any(w.startswith("total:") for w in wrong)

    def lines_ok(r: dict) -> bool:
        return not any(k == "everything" or k.startswith("line") for k in r["bad"])

    def arabic(rows: list[dict]) -> list[dict]:
        return [r for r in rows if r["digits"] == "ARABIC_INDIC"]

    table = [
        ("Invoices scored", lambda R: f"{len(R)} of {len(answers)}"),
        ("Total amount is right", lambda R: share(total_ok, R)),
        (
            "Date and invoice number are right",
            lambda R: share(right("date", "invoice_number"), R),
        ),
        ("Currency is right", lambda R: share(right("currency"), R)),
        ("Every line item is right", lambda R: share(lines_ok, R)),
        ("Every checked number is right", lambda R: share(lambda r: not numbers(r["bad"]), R)),
        (
            "... on ١٢٣ invoices only",
            lambda R: share(lambda r: not numbers(r["bad"]), arabic(R)),
        ),
        ("Supplier name is exact", lambda R: share(right("supplier"), R)),
        ("Every item name is exact", lambda R: share(lambda r: r["names"], R)),
        (
            "**Wrong number that was not flagged**",
            lambda R: share(lambda r: numbers(r["silent"]), R),
        ),
        (
            "Wrong supplier name that was not flagged",
            lambda R: share(lambda r: "supplier" in r["silent"], R),
        ),
        (
            "Questions asked per invoice",
            lambda R: f"{sum(len(r['asked']) for r in R) / len(R):.2f}",
        ),
        ("Invoices with no question", lambda R: share(lambda r: not r["asks"], R)),
        (
            "Needless questions (nothing was wrong)",
            lambda R: str(sum(len(r["asked"] - set(r["bad"]) - {"all"}) for r in R)),
        ),
        (
            "Seconds per invoice (both reads)",
            lambda R: f"{statistics.median(r['seconds'] for r in R):.0f}",
        ),
        (
            "Tokens per invoice (both reads)",
            lambda R: f"{statistics.mean(r['tokens'] for r in R):.0f}",
        ),
        ("Handwritten invoices", lambda R: "not tested yet"),
        ("Lira totals", lambda R: "not tested yet"),
        ("Model and date", lambda R: f"{R[0]['model']}, {max(r['when'] for r in R)}"),
    ]
    text = f"Prompts {PROMPTS_ID}, {data.name}\n\n"
    for m, n in missing.items():
        text += f"**NOT FINISHED: {m} is missing {n} of {len(answers)} invoices. "
        text += "Run it again before comparing.**\n\n"
    text += "| What is checked | " + " | ".join(results) + " |\n"
    text += "|---" * (len(results) + 1) + "|\n"
    for label, f in table:
        text += f"| {label} | " + " | ".join(f(R) for R in results.values()) + " |\n"
    for m, R in results.items():
        text += f"\n## Mistakes: {m}\n"
        for r in R:
            for part, what in r["bad"].items():
                state = "NOT FLAGGED" if part in r["silent"] else "flagged"
                text += f"- {state} | {r['id']} | {'; '.join(what)}\n"
    (base / "report.md").write_text(text, encoding="utf-8")
    print(text, f"\nSaved in {base / 'report.md'}")
    return text


def find_data(name: str) -> pathlib.Path:
    return HERE / name if (HERE / name).is_dir() else pathlib.Path(name)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("model", choices=MODELS)
    r.add_argument("--limit", type=int)
    for p in (r, sub.add_parser("report")):
        p.add_argument("--data", default="akeed_testset")
        p.add_argument("--results", default=str(HERE / "results"))
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="  %(message).300s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    if args.cmd == "run":
        asyncio.run(run(args))
    else:
        report(args)


if __name__ == "__main__":
    main()
