from __future__ import annotations

import asyncio

import httpx
import pytest

from app.application.iservices.ireading_service import IReadingService
from app.application.iservices.llm.ivision_client import IVisionClient
from app.application.services.reading_service import ReadingService
from app.core.config import Settings
from app.core.container import container
from app.core.exceptions import DailyLimitError, VisionUnavailableError
from app.core.prompts import load_prompts
from app.core.registry import build_models
from tests.unit.fakes import FakeVisionClient, invoice, picture

KEY = "test-internal-key-123"


@pytest.fixture
async def api(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_KEY", KEY)
    monkeypatch.setenv("GEMINI_API_KEY", "not-a-real-key")
    from app.main import app

    container.bind_instance(Settings, Settings(_env_file=None, INTERNAL_API_KEY=KEY))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


def use(first: object, check: object | None = None) -> FakeVisionClient:
    vision = FakeVisionClient(first, check)
    use_models(vision)
    return vision


def use_models(*models: IVisionClient, seconds: float = 5) -> None:
    settings = Settings(INTERNAL_API_KEY=KEY, VISION_SECONDS_PER_MODEL=seconds)
    service = ReadingService(list(models), load_prompts(), settings)
    container.bind_instance(IReadingService, service)


async def send(api, data: bytes, key: str = KEY) -> httpx.Response:
    files = {"file": ("invoice.png", data)}
    return await api.post("/invoices/read", headers={"X-Internal-Key": key}, files=files)


async def test_reads_an_invoice_and_marks_the_doubt(api):
    other = invoice()
    other["lines"][1]["quantity"] = 9
    vision = use(invoice(), other)
    response = await send(api, picture())
    assert response.status_code == 200
    body = response.json()
    assert body["invoice"]["supplier"] == "مؤسسة النور للتجارة"
    assert body["invoice"]["total_lbp"] == 3427850
    assert body["flags"] == {"line 2": ["reads_differ"]}
    assert body["other_values"] == {"line 2": {"quantity": 9.0}}
    assert body["tokens"] == 200
    assert len(vision.images) == 2


async def test_only_the_backend_can_call_it(api):
    vision = use(invoice())
    assert (await send(api, picture(), key="wrong")).status_code == 401
    assert (await api.post("/invoices/read")).status_code == 401
    assert vision.images == []


@pytest.mark.parametrize(
    ("first", "status", "code"),
    [("sorry", 502, "unusable_reply"), (DailyLimitError("20 a day"), 503, "daily_limit")],
)
async def test_problems_have_a_clear_code(api, first, status, code):
    use(first)
    response = await send(api, picture())
    assert (response.status_code, response.json()["error"]["code"]) == (status, code)


@pytest.mark.parametrize(
    "problem", [DailyLimitError("20 a day"), VisionUnavailableError("bad key"), "sorry"]
)
async def test_another_model_reads_what_the_first_cannot(api, problem, caplog):
    second = FakeVisionClient(invoice(), name="second")
    # One good answer of the first model is not mixed with one of the second
    use_models(FakeVisionClient(invoice(total=1), problem, name="first"), second)
    body = (await send(api, picture())).json()
    assert (body["model"], body["invoice"]["total"], body["flags"]) == ("second", 38.3, {})
    assert len(second.images) == 2
    assert "first could not read an invoice" in caplog.text


async def test_the_second_model_rests_while_the_first_works(api):
    second = FakeVisionClient(invoice(), name="second")
    use_models(FakeVisionClient(invoice(), name="first"), second)
    assert (await send(api, picture())).json()["model"] == "first"
    assert second.images == []


async def test_when_no_model_can_the_problem_that_may_pass_is_told(api):
    today, busy = DailyLimitError("20 a day"), VisionUnavailableError("busy")
    for first, second, code in (
        (today, today, "daily_limit"),
        (today, busy, "vision_unavailable"),  # tomorrow is too late: it may work in a minute
        (busy, today, "vision_unavailable"),
        ("sorry", busy, "unusable_reply"),
    ):
        use_models(FakeVisionClient(first), FakeVisionClient(second))
        response = await send(api, picture())
        assert response.json()["error"]["code"] == code, (first, second)


async def test_a_model_that_never_answers_is_left_behind(api):
    stopped = []

    class Stuck(FakeVisionClient):
        async def ask(self, prompt, image):
            try:
                await asyncio.sleep(60)
            finally:
                stopped.append(prompt)

    use_models(Stuck(None, name="stuck"), FakeVisionClient(invoice(), name="second"), seconds=0.05)
    assert (await send(api, picture())).json()["model"] == "second"
    assert len(stopped) == 2


async def test_all_models_get_their_turn_in_the_time_the_caller_waits(api):
    class Silent(FakeVisionClient):
        async def ask(self, prompt, image):
            await asyncio.sleep(60)

    use_models(Silent(None), Silent(None), FakeVisionClient(invoice(), name="third"), seconds=50)
    files = {"file": ("invoice.png", picture())}
    headers = {"X-Internal-Key": KEY}
    async with asyncio.timeout(1):
        quick = await api.post("/invoices/read?seconds=0.3", headers=headers, files=files)
    assert quick.json()["model"] == "third"
    never = await api.post("/invoices/read?seconds=0", headers=headers, files=files)
    assert never.status_code == 422


async def test_the_first_model_gets_half_of_the_time_and_leaves_what_it_does_not_use():
    times = []

    class Timed(ReadingService):
        async def _read_with(self, model, image, seconds):
            times.append(round(seconds))
            raise VisionUnavailableError("down")

    three = [FakeVisionClient(None) for _ in range(3)]
    settings = Settings(_env_file=None, INTERNAL_API_KEY=KEY)
    service = Timed(three, load_prompts(), settings)
    for seconds in (90, 300, None):
        with pytest.raises(VisionUnavailableError):
            await service.read(picture(), seconds)
    # Here every model fails at once, so the last one still has nearly everything
    assert times == [43, 43, 85, 140, 140, 140, 140, 140, 140]


def models_with(**changes: str) -> list[str]:
    keys = {"INTERNAL_API_KEY": KEY, "GEMINI_API_KEY": "g", "GROQ_API_KEY": "q"}
    return [model.name for model in build_models(Settings(_env_file=None, **{**keys, **changes}))]


def test_the_models_and_their_order(caplog):
    gemini = ["gemini:gemini-3.8-flash", "gemini:gemini-3.5-flash-lite"]
    assert models_with() == [*gemini, "groq:qwen/qwen3.8-27b"]
    assert caplog.text == ""

    # Without its key a fallback is skipped, and we are told
    assert models_with(GROQ_API_KEY="") == gemini
    assert "GROQ_API_KEY must be set" in caplog.text

    assert models_with(VISION_MODELS="openrouter:a/b:free", OPENROUTER_API_KEY="o") == [
        "openrouter:a/b:free"
    ]


@pytest.mark.parametrize("models", ["", "gemini", "gemini:", "nobody:x", "openai:gpt"])
def test_it_does_not_start_without_a_first_model(models):
    with pytest.raises(ValueError):
        models_with(VISION_MODELS=models, OPENAI_API_KEY="")


async def test_a_bad_file_never_reaches_the_model(api):
    vision = use(invoice())
    response = await send(api, b"not a picture")
    assert (response.status_code, response.json()["error"]["code"]) == (422, "bad_file")
    big = await send(api, b"x" * (10 * 1024 * 1024 + 1))
    assert "larger than 10 MB" in big.json()["error"]["message"]
    assert vision.images == []


async def test_health(api):
    assert (await api.get("/healthz")).json() == {"status": "ok"}
