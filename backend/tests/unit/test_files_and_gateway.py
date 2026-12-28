from __future__ import annotations

import asyncio

import httpx
import pytest

from app.application.services.ai_gateway import AIGateway
from app.application.services.invoices.files import file_type
from app.core.config import Settings
from app.core.exceptions import BadFileError, ReadingFailedError
from app.infrastructure.storage.local_file_storage import LocalFileStorage

ANSWER = {
    "invoice": {"supplier": "النور", "date": "2027-01-14", "total": 38.3, "lines": []},
    "flags": {"date": ["reads_differ"], "line list": ["maths"]},
    "other_values": {"date": {"date": "2027-01-24"}},
    "model": "fake",
    "seconds": 1.0,
    "tokens": 10,
}


def settings(**changes) -> Settings:
    base = {
        "DATABASE_URL": "postgresql://x/y",
        "JWT_SECRET": "x" * 32,
        "INTERNAL_API_KEY": "k" * 16,
    }
    return Settings(_env_file=None, **{**base, "AI_SERVICE_URL": "http://ai.test/", **changes})


def gateway(reply: httpx.Response | Exception) -> tuple[AIGateway, list[httpx.Request]]:
    seen = []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if isinstance(reply, Exception):
            raise reply
        return reply

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    return AIGateway(settings(), client), seen


async def test_a_reading_arrives_with_its_flags():
    ai, seen = gateway(httpx.Response(200, json=ANSWER))
    reading = await ai.read_invoice(b"photo")
    assert str(reading.values.total) == "38.3"
    assert [flag.part for flag in reading.flags] == ["date", "line list"]
    assert reading.flags[0].other_values == {"date": "2027-01-24"}
    assert str(seen[0].url) == "http://ai.test/invoices/read?seconds=300.0"
    assert seen[0].headers["x-internal-key"] == "k" * 16

    await ai.read_invoice(b"photo", seconds=40)
    assert str(seen[1].url) == "http://ai.test/invoices/read?seconds=40"


@pytest.mark.parametrize(
    ("reply", "reason"),
    [
        (httpx.Response(503, json={"error": {"code": "daily_limit"}}), "daily_limit"),
        (httpx.Response(422, json={"error": {"code": "bad_file"}}), "bad_file"),
        (httpx.Response(401, json={"error": {"code": "unauthorized"}}), "ai_unavailable"),
        (httpx.Response(502, text="<html>"), "ai_unavailable"),
        (httpx.Response(200, json={"invoice": {}}), "ai_unavailable"),
        (httpx.ReadTimeout("slow"), "ai_unavailable"),
    ],
)
async def test_every_failure_has_a_reason(reply, reason):
    ai, _ = gateway(reply)
    with pytest.raises(ReadingFailedError) as error:
        await ai.read_invoice(b"photo")
    assert error.value.reason == reason


async def test_a_big_upload_is_read_a_few_at_a_time():
    now = most = 0

    async def handle(_: httpx.Request) -> httpx.Response:
        nonlocal now, most
        now += 1
        most = max(most, now)
        await asyncio.sleep(0.01)
        now -= 1
        return httpx.Response(200, json=ANSWER)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    ai = AIGateway(settings(AI_READS_AT_ONCE=3), client)
    await asyncio.gather(*(ai.read_invoice(b"photo") for _ in range(12)))
    assert most == 3


def test_the_file_type_comes_from_its_content():
    assert file_type(b"\xff\xd8\xff\xe0rest") == "image/jpeg"
    assert file_type(b"%PDF-1.7") == "application/pdf"
    assert file_type(b"RIFF\0\0\0\0WEBPVP8 ") == "image/webp"
    with pytest.raises(BadFileError, match="HEIC"):
        file_type(b"\0\0\0\x18ftypheic")
    for bad in (b"", b"<html>", b"MZ\x90"):
        with pytest.raises(BadFileError):
            file_type(bad)


async def test_photos_are_kept_and_deleted(tmp_path):
    files = LocalFileStorage(settings(UPLOAD_DIR=tmp_path / "new"))
    key = await files.save(b"photo")
    assert await files.read(key) == b"photo"
    await files.delete(key)
    await files.delete(key)
    assert await files.read(key) is None
    with pytest.raises(ValueError, match="storage key"):
        await files.read("../.env")
