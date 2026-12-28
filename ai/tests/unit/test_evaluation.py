from __future__ import annotations

import argparse
import copy
import json

import pytest

from app.application.services.reading.parser import parse_invoice
from app.core.exceptions import DailyLimitError
from evaluation import evaluate
from tests.unit.fakes import FakeVisionClient, invoice, picture

# Invented, because the real answers are not in git
ANSWERS = [
    {
        **{part: value for part, value in invoice().items() if part != "total_lbp"},
        "id": f"T{number}",
        "invoice_number": f"INV-{number}",
        "language": language,
        "digits": digits,
        "image_quality": "light",
        "image": f"images/T{number}.png",
    }
    for number, (language, digits) in enumerate(
        [("ar", "ARABIC_INDIC"), ("ar", "WESTERN"), ("en", "WESTERN"), ("fr", "WESTERN")] * 2
    )
]


@pytest.fixture(autouse=True)
def _data(tmp_path):
    images = tmp_path / "practice" / "images"
    images.mkdir(parents=True)
    for key in ANSWERS:
        (images / f"{key['id']}.png").write_bytes(picture())
    lines = [json.dumps(key, ensure_ascii=False) for key in ANSWERS]
    (tmp_path / "practice" / "answers.jsonl").write_text("\n".join(lines), encoding="utf-8")


def options(tmp_path, **more) -> argparse.Namespace:
    data = str(tmp_path / "practice")
    defaults = {"model": "gemini", "data": data, "results": str(tmp_path)}
    return argparse.Namespace(**{**defaults, "limit": None, **more})


def save(folder, key: dict, first: object, check: object) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for p, reply in (("a", first), ("b", check)):
        text = reply if isinstance(reply, str) else json.dumps({"total_lbp": 0, **reply})
        saved = {"text": text, "seconds": 1, "total_tokens": 10, "model": "m", "when": "2026"}
        (folder / f"{key['id']}_{p}.json").write_text(json.dumps(saved), encoding="utf-8")


def test_a_perfect_read_of_every_invoice(tmp_path):
    for key in ANSWERS:
        save(tmp_path, key, key, key)
    rows = evaluate.score(tmp_path, ANSWERS)
    assert len(rows) == 8
    assert all(not r["bad"] and not r["asks"] and r["names"] for r in rows)


def test_a_mistake_both_reads_make_is_counted_as_silent(tmp_path):
    wrong = {**ANSWERS[0], "invoice_number": "INV-9"}
    save(tmp_path, ANSWERS[0], wrong, wrong)
    assert list(evaluate.score(tmp_path, ANSWERS)[0]["silent"]) == ["invoice_number"]


def test_one_wrong_line_total_is_one_question(tmp_path):
    wrong = copy.deepcopy(ANSWERS[1])
    wrong["lines"][1]["line_total"] += 100
    save(tmp_path, ANSWERS[1], wrong, ANSWERS[1])
    row = evaluate.score(tmp_path, ANSWERS)[0]
    assert row["asks"] == {"line 2", "line list"}
    assert row["asked"] == {"line 2"}
    assert not row["silent"]


def test_a_row_missing_from_both_reads_is_still_asked_about(tmp_path):
    short = copy.deepcopy(ANSWERS[1])
    short["lines"].pop()
    save(tmp_path, ANSWERS[1], short, short)
    assert evaluate.score(tmp_path, ANSWERS)[0]["asked"] == {"line list"}


def test_an_unusable_reply_is_a_mistake_but_not_a_silent_one(tmp_path):
    save(tmp_path, ANSWERS[0], "sorry", "sorry")
    row = evaluate.score(tmp_path, ANSWERS)[0]
    assert (list(row["bad"]), row["silent"]) == (["everything"], {})


async def test_run_saves_replies_and_the_report_warns_about_missing_ones(tmp_path, capsys):
    await evaluate.run(options(tmp_path, limit=3), FakeVisionClient(ANSWERS[0]))
    text = evaluate.report(options(tmp_path))
    assert "missing 5 of 8" in text
    assert "| Invoices scored | 3 of 8 |" in text
    again = FakeVisionClient(ANSWERS[0])
    await evaluate.run(options(tmp_path, limit=3), again)
    assert again.images == []  # nothing is asked twice


async def test_the_daily_limit_stops_the_run(tmp_path):
    with pytest.raises(SystemExit, match="Daily limit"):
        await evaluate.run(options(tmp_path), FakeVisionClient(DailyLimitError("20 a day")))


def test_other_prompts_never_reuse_old_results(tmp_path, monkeypatch):
    save(tmp_path / evaluate.PROMPTS_ID / "practice" / "gemini", ANSWERS[0], *ANSWERS[:2])
    assert "1 of 8" in evaluate.report(options(tmp_path))
    monkeypatch.setattr(evaluate, "PROMPTS_ID", "changed")
    with pytest.raises(SystemExit, match="No results yet"):
        evaluate.report(options(tmp_path))


def test_every_practice_answer_can_be_read():
    practice = evaluate.HERE / "akeed_practice"
    if not practice.exists():
        pytest.skip("the practice invoices are not in git")
    assert all(parse_invoice(key).currency for key in evaluate.load_answers(practice))
