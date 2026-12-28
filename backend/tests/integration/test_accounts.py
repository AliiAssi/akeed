from __future__ import annotations

import pytest

from tests.integration.conftest import PASSWORD, together

NEW = {"email": "New@IT.test", "password": PASSWORD, "name": "New", "role": "accountant"}


async def test_register_login_and_me(client):
    created = await client.post("/api/v1/auth/register", json=NEW)
    assert created.status_code == 201
    login = await client.post(
        "/api/v1/auth/login", json={"email": "new@it.test", "password": PASSWORD}
    )
    token = login.json()["access_token"]
    me = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert (me.json()["email"], me.json()["role"]) == ("new@it.test", "accountant")
    assert "password" not in me.text


async def test_wrong_password_and_unknown_email_look_the_same(client):
    await client.post("/api/v1/auth/register", json=NEW)
    answers = [
        await client.post("/api/v1/auth/login", json={"email": email, "password": "wrong-one"})
        for email in ("new@it.test", "nobody@it.test")
    ]
    assert [a.status_code for a in answers] == [401, 401]
    assert answers[0].json() == answers[1].json()


async def test_one_account_per_email_even_at_the_same_moment(client):
    answers = await together(*(client.post("/api/v1/auth/register", json=NEW) for _ in range(3)))
    assert sorted(a.status_code for a in answers) == [201, 409, 409]


@pytest.mark.parametrize(
    "change",
    [
        {"password": "abc#1"},
        {"password": "كلمة" * 20},  # more than the 72 bytes bcrypt reads
        {"email": "not-an-email"},
        {"role": "admin"},
        {"role": "shop"},  # without a shop name
        {"name": "   "},
    ],
)
async def test_bad_registrations(client, change):
    response = await client.post("/api/v1/auth/register", json={**NEW, **change})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert {**NEW, **change}["password"] not in response.text


async def test_everything_needs_a_sign_in(client):
    from app.main import app

    open_paths = {f"/api/v1/auth/{name}" for name in ("register", "login", "google", "config")}
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        is_guest = path.startswith("/api/v1/guest")  # see test_guest.py
        if path.startswith("/api/v1") and path not in open_paths and not is_guest:
            for method in methods:
                url = path.format(shop_id=1, invoice_id=1, accountant_id=1)
                response = await client.request(method, url)
                assert response.status_code == 401, (method, path)
                checked += 1
    assert checked >= 14
    bad = await client.get("/api/v1/me", headers={"Authorization": "Bearer nonsense"})
    assert bad.status_code == 401


async def test_health(client):
    assert (await client.get("/healthz")).json() == {"status": "ok", "database": "ok"}


async def test_a_database_error_never_carries_the_data():
    """Errors go to the log and to Discord, so no email or amount may be in them."""
    from sqlalchemy import text
    from sqlalchemy.exc import DBAPIError

    from app.core.container import container

    async with container.session_factory() as session:
        with pytest.raises(DBAPIError) as error:
            await session.execute(text("SELECT 1 / 0, :email"), {"email": "ali@it.test"})
    assert "ali@it.test" not in str(error.value)
