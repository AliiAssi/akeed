from __future__ import annotations

import asyncio
import os
import subprocess
from pathlib import Path

import httpx
import pytest

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")
WEB_DIR = Path(__file__).resolve().parents[2]
PASSWORD = "Password#123"
PNG = b"\x89PNG\r\n\x1a\n" + b"a picture"

if TEST_DATABASE_URL:
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    os.environ["JWT_SECRET"] = "integration-test-secret-0123456789ab"
    os.environ["AI_SERVICE_URL"] = "http://ai.test"
    os.environ["INTERNAL_API_KEY"] = "integration-internal-key"
    os.environ["BCRYPT_ROUNDS"] = "4"
    os.environ["GOOGLE_CLIENT_ID"] = "test.apps.googleusercontent.com"


def reading(**changes) -> dict:
    """What the AI service answers for an easy invoice."""
    return {
        "supplier": "مؤسسة النور للتجارة",
        "invoice_number": "0417",
        "date": "2027-01-14",
        "currency": "USD",
        "lines": [
            {
                "description": "مناديل ورقية",
                "quantity": 12,
                "unit_price": 1.5,
                "discount": 0,
                "line_total": 18,
            },
            {
                "description": "صابون سائل",
                "quantity": 6,
                "unit_price": 2.75,
                "discount": 0,
                "line_total": 16.5,
            },
        ],
        "subtotal": 34.5,
        "tax": 3.8,
        "shipping": 0,
        "rounding": 0,
        "total": 38.3,
        "total_lbp": 0,
        **changes,
    }


class Person:
    """Someone signed in, with the calls they make."""

    def __init__(self, client: httpx.AsyncClient, token: dict) -> None:
        self._client = client
        self._headers = {"Authorization": f"Bearer {token['access_token']}"}
        self.email = token["user"]["email"]
        self.id = token["user"]["id"]
        self.shop = 0

    async def call(self, method: str, path: str, status: int = 200, **options):
        response = await self._client.request(
            method, f"/api/v1{path}", headers=self._headers, **options
        )
        assert response.status_code == status, response.text
        is_json = response.headers.get("content-type") == "application/json"
        return response.json() if is_json and response.content else response

    async def upload(self, shop: int | None = None, data: bytes = PNG, status: int = 201) -> dict:
        path = f"/shops/{shop or self.shop}/invoices"
        return await self.call("POST", path, status, files={"file": ("photo.png", data)})


@pytest.fixture(scope="session")
def _migrated() -> None:
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not set")
    subprocess.run(["uv", "run", "alembic", "upgrade", "head"], check=True, cwd=WEB_DIR,
                   env={**os.environ, "DATABASE_URL": TEST_DATABASE_URL})  # fmt: skip


# One app and one engine for the whole session
@pytest.fixture(scope="session")
async def client(_migrated, tmp_path_factory):
    os.environ["UPLOAD_DIR"] = str(tmp_path_factory.mktemp("uploads"))
    from app.core.container import container
    from app.main import app

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    await container.engine.dispose()


# Every test starts from empty tables
@pytest.fixture(autouse=True)
async def _clean(client):
    from sqlalchemy import text

    from app.core.container import container

    async with container.session_factory() as session, session.begin():
        await session.execute(text("TRUNCATE users, guest_usage RESTART IDENTITY CASCADE"))


@pytest.fixture
def ai(client):
    """The AI service, played by the test: set `answer`, `flags`, `other` or `failure`."""
    from app.application.dtos.invoice_dto import FlagDTO, InvoiceValuesDTO, ReadingDTO
    from app.application.iservices.iai_gateway import IAIGateway
    from app.core.container import container
    from app.core.exceptions import ReadingFailedError

    class FakeAI(IAIGateway):
        def __init__(self) -> None:
            self.answer, self.flags, self.other = reading(), {}, {}
            self.failure: str | None = None
            self.seen: list[bytes] = []
            self.seconds: float | None = None
            self.during = None

        async def read_invoice(self, data: bytes, seconds: float | None = None) -> ReadingDTO:
            self.seen.append(data)
            self.seconds = seconds
            if self.during:
                await self.during()
            if self.failure == "crash":
                raise RuntimeError("something nobody expected")
            if self.failure:
                raise ReadingFailedError(self.failure)
            flags = [
                FlagDTO(part=part, reasons=reasons, other_values=self.other.get(part, {}))
                for part, reasons in self.flags.items()
            ]
            values = InvoiceValuesDTO.model_validate(self.answer)
            return ReadingDTO(values=values, flags=flags, model="fake", raw={"invoice": "raw"})

        async def aclose(self) -> None: ...

    fake = FakeAI()
    container.bind_instance(IAIGateway, fake)
    return fake


@pytest.fixture
def person(client):
    async def sign_up(name: str, role: str = "shop", shop_name: str = "دكان الحي") -> Person:
        body = {"email": f"{name}@it.test", "password": PASSWORD, "name": name, "role": role}
        if role == "shop":
            body["shop_name"] = shop_name
        response = await client.post("/api/v1/auth/register", json=body)
        assert response.status_code == 201, response.text
        someone = Person(client, response.json())
        if role == "shop":
            someone.shop = (await someone.call("GET", "/shops?month=2027-01"))[0]["id"]
        return someone

    return sign_up


@pytest.fixture
async def ali(person, ai) -> Person:
    return await person("ali")


async def together(*calls):
    return await asyncio.gather(*calls)
