from __future__ import annotations

import json

import httpx
import pytest

from app.application.dtos.vision_dto import ImageDTO
from app.application.services.llm import resilient_client
from app.application.services.llm.openai_compatible_client import OpenAICompatibleClient
from app.application.services.llm.providers import PROVIDERS, build_vision_client
from app.application.services.llm.resilient_client import ResilientVisionClient
from app.core.config import Settings
from app.core.exceptions import DailyLimitError, VisionUnavailableError

IMAGE = ImageDTO(data=b"abc", media_type="image/png")
GOOD = httpx.Response(
    200,
    json={
        "model": "m-1",
        "choices": [{"finish_reason": "stop", "message": {"content": "{}"}}],
        "usage": {"prompt_tokens": 5, "total_tokens": 9},
    },
)
EMPTY = httpx.Response(200, json={"choices": [{"message": {"content": None}}]})


def client(*replies: httpx.Response | Exception) -> tuple[OpenAICompatibleClient, list]:
    queue, seen = list(replies), []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        reply = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(reply, Exception):
            raise reply
        return reply

    http = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    return OpenAICompatibleClient("p", "http://model.test/chat", "secret-key", "m-1", 5, http), seen


@pytest.fixture
def waits(monkeypatch) -> list[float]:
    slept: list[float] = []

    async def sleep(seconds: float) -> None:
        slept.append(seconds)

    monkeypatch.setattr(resilient_client.asyncio, "sleep", sleep)
    return slept


async def test_request_and_reply():
    model, seen = client(GOOD)
    reply = await model.ask("read this", IMAGE)
    assert (reply.text, reply.model, reply.finish, reply.total_tokens) == ("{}", "m-1", "stop", 9)
    content = json.loads(seen[0].content)["messages"][0]["content"]
    assert content[0] == {"type": "text", "text": "read this"}
    assert content[1]["image_url"]["url"] == "data:image/png;base64,YWJj"
    assert seen[0].headers["authorization"] == "Bearer secret-key"


async def test_a_passing_problem_is_tried_again(waits):
    busy = httpx.Response(429, text="Please retry in 7.5s")
    model, seen = client(httpx.ConnectError("down"), busy, GOOD)
    assert (await ResilientVisionClient(model).ask("p", IMAGE)).text == "{}"
    assert len(seen) == 3
    assert waits == [2, 7.5]


async def test_an_empty_reply_is_never_returned(waits):
    model, seen = client(EMPTY)
    with pytest.raises(VisionUnavailableError, match="empty reply"):
        await ResilientVisionClient(model).ask("p", IMAGE)
    assert len(seen) == 4


async def test_a_limit_per_minute_is_waited_out(waits):
    model, _ = client(httpx.Response(429, text="Please retry in 52.1s."), GOOD)
    assert (await ResilientVisionClient(model).ask("p", IMAGE)).text == "{}"
    assert waits == [52.1]


async def test_the_daily_limit_is_not_tried_again(waits):
    body = "limit: 20, Generate content requests per day limit exceeded. Please retry in 5h4m8.7s."
    model, seen = client(httpx.Response(429, text=body))
    with pytest.raises(DailyLimitError):
        await ResilientVisionClient(model).ask("p", IMAGE)
    assert len(seen) == 1


async def test_a_very_long_wait_is_not_worth_it(waits):
    model, seen = client(httpx.Response(503, headers={"Retry-After": "200"}))
    with pytest.raises(VisionUnavailableError):
        await ResilientVisionClient(model).ask("p", IMAGE)
    assert (len(seen), waits) == (1, [])


async def test_retry_after_can_be_a_date(waits):
    dated = httpx.Response(503, headers={"Retry-After": "Mon, 28 Dec 2026 10:00:00 GMT"})
    model, _ = client(dated, GOOD)
    await ResilientVisionClient(model).ask("p", IMAGE)
    assert waits == [2]


async def test_the_key_never_appears_in_an_error():
    model, _ = client(httpx.Response(400, text="bad key secret-key"))
    with pytest.raises(VisionUnavailableError) as error:
        await model.ask("p", IMAGE)
    assert "secret-key" not in error.value.message
    assert not error.value.retryable


def test_every_provider_can_be_built_and_a_missing_key_is_explained():
    keys = {key: "k" for _, key in PROVIDERS.values()}
    settings = Settings(_env_file=None, INTERNAL_API_KEY="x" * 16, **keys)
    for provider in PROVIDERS:
        build_vision_client(settings, provider, "m")
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        build_vision_client(settings.model_copy(update={"OPENAI_API_KEY": ""}), "openai", "m")
    with pytest.raises(ValueError, match="Unknown model provider"):
        build_vision_client(settings, "nope", "m")
