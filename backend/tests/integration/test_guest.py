from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta

import pytest

from app.application.dtos.invoice_dto import ReadingDTO
from app.application.services import guest_service
from app.core.auth import create_guest_token
from tests.integration.conftest import PNG, together

KEY = "integration-internal-key"
SECRET = "integration-test-secret-0123456789ab"


class Guest:
    """One browser at one IP address, behind the frontend's server."""

    def __init__(self, client, ip: str = "203.0.113.7") -> None:
        self._client = client
        self.headers = {"X-Client-IP": ip, "X-Internal-Key": KEY}

    async def start(self) -> dict:
        response = await self._client.get("/api/v1/guest", headers=self.headers)
        assert response.status_code == 200, response.text
        self.headers["X-Guest-Token"] = response.json()["guest_token"]
        return response.json()

    async def sample(self, number: int = 1, status: int = 200) -> dict:
        path = f"/api/v1/guest/samples/{number}/read"
        response = await self._client.post(path, headers=self.headers)
        assert response.status_code == status, response.text
        return response.json()

    async def photo(self, data: bytes = PNG, status: int = 200) -> dict:
        response = await self._client.post(
            "/api/v1/guest/read", headers=self.headers, files={"file": ("photo.png", data)}
        )
        assert response.status_code == status, response.text
        return response.json()


@pytest.fixture
def guest(client, ai):
    async def new(ip: str = "203.0.113.7") -> Guest:
        someone = Guest(client, ip)
        await someone.start()
        return someone

    return new


@pytest.fixture
def limits(client):
    """Change the settings of guest mode for one test."""
    from app.core.config import Settings
    from app.core.container import container

    settings = container.resolve(Settings)

    def change(**new) -> None:
        container.bind_instance(Settings, settings.model_copy(update=new))

    change(GUEST_READS_PER_BROWSER=5, GUEST_READS_PER_IP=15, GUEST_READS_PER_DAY=100)
    yield change
    container.bind_instance(Settings, settings)


@pytest.fixture(autouse=True)
def _saved(monkeypatch, limits):
    """A saved reading that no live one looks like."""
    saved = ReadingDTO(values={"supplier": "SAVED"}, flags=[], model="then", raw={})
    monkeypatch.setattr(guest_service, "saved_reading", lambda number: saved)


async def rows(sql: str) -> list:
    from sqlalchemy import text

    from app.core.container import container

    async with container.session_factory() as session:
        return list(await session.execute(text(sql)))


async def test_a_guest_sees_the_values_and_the_yellow_marks(guest, ai, client):
    ai.flags, ai.other = {"date": ["reads_differ"]}, {"date": {"date": "2027-01-24"}}
    someone = await guest()
    answer = await someone.photo()
    assert (answer["supplier"], answer["total"]) == ("مؤسسة النور للتجارة", "38.3")
    assert answer["flags"] == [
        {"part": "date", "reasons": ["reads_differ"], "other_values": {"date": "2027-01-24"}}
    ]
    assert (answer["saved"], answer["reads_left"]) == (False, 4)
    assert ai.seen == [PNG]
    assert ai.seconds == 90  # so that every model gets its turn before the guest gives up
    assert "id" not in answer and "raw" not in answer


async def test_nothing_of_a_guest_is_stored(guest, ai, client):
    from app.core.config import Settings
    from app.core.container import container

    folder = container.resolve(Settings).UPLOAD_DIR
    before = sorted(folder.rglob("*")) if folder.exists() else []
    await (await guest("198.51.100.23")).photo()
    assert (sorted(folder.rglob("*")) if folder.exists() else []) == before
    assert await rows("SELECT id FROM invoices") == []
    # Only counts, and neither the address nor the browser can be read in them
    kept = await rows("SELECT who, reads FROM guest_usage ORDER BY who")
    assert [reads for _, reads in kept] == [1, 1, 1]
    assert "198.51" not in str(kept)


async def test_the_samples(guest, ai, client):
    started = await Guest(client).start()
    assert started["samples"] == [1, 2, 3]
    for number in started["samples"]:
        photo = await client.get(f"/api/v1/guest/samples/{number}/photo")
        assert photo.headers["content-type"] == "image/png"
        someone = await guest()
        assert (await someone.sample(number))["saved"] is False
        assert ai.seen[-1] == photo.content  # read live, and it is the one we showed
    await someone.sample(4, status=404)
    assert (await client.get("/api/v1/guest/samples/4/photo")).status_code == 404


async def test_five_a_day_for_one_browser(guest, ai):
    someone = await guest()
    for left in (4, 3, 2, 1, 0):
        assert (await someone.sample())["reads_left"] == left
    for refused in (await someone.sample(status=429), await someone.photo(status=429)):
        assert refused["error"]["code"] == "guest_limit"
        assert refused["error"]["details"]["limit"] == "browser"
    assert len(ai.seen) == 5
    status = await someone.start()
    assert (status["reads_left"], status["reads_per_day"]) == (0, 5)
    assert (await (await guest()).sample())["reads_left"] == 4  # another browser


async def test_clicking_many_times_at_once_does_not_pass_the_limit(guest, ai):
    someone = await guest()

    async def slowly() -> None:
        await asyncio.sleep(0.02)

    ai.during = slowly
    headers = someone.headers
    path = "/api/v1/guest/samples/1/read"
    answers = await together(*(someone._client.post(path, headers=headers) for _ in range(12)))
    assert sorted(a.status_code for a in answers) == [200] * 5 + [429] * 7
    assert len(ai.seen) == 5


async def test_a_new_token_does_not_pass_the_limit_of_the_ip(guest, ai, limits):
    limits(GUEST_READS_PER_IP=6)
    for _ in range(6):
        await (await guest()).sample()
    refused = await (await guest()).sample(status=429)
    assert refused["error"]["details"]["limit"] == "ip"
    assert (await (await guest("203.0.113.8")).sample())["saved"] is False


async def test_the_total_of_all_guests(guest, ai, limits, caplog):
    limits(GUEST_READS_PER_DAY=2)
    first, second = await guest("203.0.113.1"), await guest("203.0.113.2")
    await first.sample()
    with caplog.at_level(logging.WARNING):
        await second.photo()
    assert "guests used all their 2 reads" in caplog.text

    # Samples go on with the saved reading, and it costs the guest nothing
    answer = await first.sample()
    assert (answer["saved"], answer["supplier"], answer["reads_left"]) == (True, "SAVED", 4)
    refused = await first.photo(status=429)
    assert refused["error"]["details"]["limit"] == "everybody"
    status = await first.start()
    assert (status["samples_only"], status["reads_left"]) == (True, 4)
    assert len(ai.seen) == 2


async def test_guests_can_be_switched_off(guest, ai, limits):
    limits(GUEST_READS_PER_DAY=0)
    someone = await guest()
    assert (await someone.sample())["saved"] is True
    await someone.photo(status=429)
    assert ai.seen == []


async def test_shops_have_no_guest_limit(guest, ali, ai, limits):
    limits(GUEST_READS_PER_DAY=1)
    await (await guest()).sample()
    for _ in range(3):
        await ali.upload()
    assert len(ai.seen) == 4


@pytest.mark.parametrize("reason", ["ai_unavailable", "daily_limit", "unusable_reply"])
async def test_when_the_ai_fails(guest, ai, reason):
    ai.failure = reason
    someone = await guest()
    answer = await someone.sample()
    assert (answer["saved"], answer["reads_left"]) == (True, 5)  # not the guest's fault
    refused = await someone.photo(status=429 if reason == "daily_limit" else 502)
    assert refused["error"]["code"] == (
        "guest_limit" if reason == "daily_limit" else "reading_failed"
    )
    assert (await someone.start())["reads_left"] == 5


async def test_a_slow_ai_does_not_keep_the_guest_waiting(guest, ai, limits):
    limits(GUEST_TIMEOUT_SECONDS=0.05)

    async def hang() -> None:
        await asyncio.sleep(5)

    ai.during = hang
    someone = await guest()
    assert (await someone.sample())["saved"] is True
    assert "timeout" in (await someone.photo(status=502))["error"]["message"]


async def test_bad_files(guest, ai, limits):
    someone = await guest()
    for not_a_photo in (b"", b"<html>", b"MZ\x90"):
        assert (await someone.photo(not_a_photo, status=422))["error"]["code"] == "bad_file"
    assert ai.seen == []
    assert (await someone.start())["reads_left"] == 5

    # One that only the AI service notices: the guest gets it back, but it cannot go on forever
    limits(GUEST_READS_PER_IP=3, GUEST_READS_PER_DAY=3)
    ai.failure = "bad_file"
    for _ in range(3):
        assert (await someone.photo(status=422))["error"]["code"] == "bad_file"
    assert (await someone.photo(status=429))["error"]["details"]["limit"] == "ip"
    ai.failure = None
    assert (await (await guest("203.0.113.9")).photo())["saved"] is False  # no harm to others


async def test_the_guest_token(client, guest, ai):
    from app.core.auth import create_access_token

    path = "/api/v1/guest/samples/1/read"
    signed_in = create_access_token(1, "shop", 0, secret=SECRET, expires_minutes=5)
    forged = create_guest_token("me", secret="another-secret-0123456789abcdefgh")
    old = create_guest_token("me", secret=SECRET, expires_days=-1)
    for token in (None, "", "nonsense", signed_in, forged, old):
        headers = {} if token is None else {"X-Guest-Token": token}
        assert (await client.post(path, headers=headers)).status_code == 401
        fresh = (await client.get("/api/v1/guest", headers=headers)).json()["guest_token"]
        assert (await client.post(path, headers={"X-Guest-Token": fresh})).status_code == 200

    # And it is no way into an account
    someone = await guest()
    bearer = {"Authorization": f"Bearer {someone.headers['X-Guest-Token']}"}
    assert (await client.get("/api/v1/me", headers=bearer)).status_code == 401


async def test_only_the_frontend_may_say_who_the_visitor_is(client, ai, limits):
    limits(GUEST_READS_PER_IP=2)
    # Without the key a made-up address changes nothing: they all share the real one
    answers = []
    for i, key in enumerate(("", "wrong", KEY + "é", "")):
        someone = Guest(client, f"203.0.113.{i}")
        someone.headers["X-Internal-Key"] = key.encode()
        await someone.start()
        response = await client.post("/api/v1/guest/samples/1/read", headers=someone.headers)
        answers.append(response.status_code)
    assert answers == [200, 200, 429, 429]


async def test_a_new_day(guest, ai, monkeypatch):
    now = datetime(2027, 1, 15, 7, 59, tzinfo=UTC)
    monkeypatch.setattr(guest_service, "_now", lambda: now)
    someone = await guest()
    for _ in range(5):
        await someone.sample()
    refused = await someone.sample(status=429)
    resets_at = datetime.fromisoformat(refused["error"]["details"]["resets_at"])
    assert resets_at == datetime(2027, 1, 15, 8, tzinfo=UTC)

    now += timedelta(minutes=1)
    assert (await someone.start())["resets_at"] == "2027-01-16T08:00:00Z"
    assert (await someone.sample())["reads_left"] == 4
    days = await rows("SELECT DISTINCT day::text FROM guest_usage")
    assert [day for (day,) in days] == ["2027-01-15"]  # yesterday is forgotten
