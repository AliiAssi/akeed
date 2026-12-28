from __future__ import annotations

import pytest

from tests.integration.conftest import PASSWORD, Person, together

SHOP = {"role": "shop", "shop_name": "دكان الحي"}


@pytest.fixture
def google(client):
    """Google, played by the test: the token "g-1:ali@it.test" is that person."""
    from app.application.dtos.user_dto import GoogleIdentityDTO
    from app.application.iservices.igoogle_verifier import IGoogleVerifier
    from app.core.container import container
    from app.core.exceptions import AuthError

    class FakeGoogle(IGoogleVerifier):
        async def verify(self, id_token: str) -> GoogleIdentityDTO:
            sub, _, email = id_token.partition(":")
            if not email:
                raise AuthError("This Google sign-in is not valid")
            return GoogleIdentityDTO(sub=sub, email=email, name="Ali")

    container.bind_instance(IGoogleVerifier, FakeGoogle())

    async def button(id_token: str, status: int = 200, **more) -> dict:
        body = {"id_token": id_token, **more}
        response = await client.post("/api/v1/auth/google", json=body)
        assert response.status_code == status, response.text
        return response.json()

    return button


async def test_the_first_time_asks_what_the_person_is(client, google):
    asked = (await google("g-1:ali@it.test", 409))["error"]
    assert asked["code"] == "signup_needed"
    assert asked["details"] == {"email": "ali@it.test", "name": "Ali"}
    await google("g-1:ali@it.test", 422, role="shop")  # a shop without a name

    ali = Person(client, await google("g-1:ali@it.test", **SHOP))
    assert [s["name"] for s in await ali.call("GET", "/shops?month=2027-01")] == ["دكان الحي"]


async def test_after_that_it_signs_in(client, google):
    first = await google("g-1:ali@it.test", role="accountant")
    # Even if the email at Google changed, and a role sent again changes nothing
    again = await google("g-1:new@it.test", **SHOP)
    assert again["user"] == first["user"]
    assert again["password_removed"] is False
    assert await Person(client, again).call("GET", "/shops?month=2027-01") == []


async def test_a_google_account_has_no_password(client, google):
    await google("g-1:ali@it.test", role="accountant")
    for password in ("", PASSWORD, "None"):
        body = {"email": "ali@it.test", "password": password}
        response = await client.post("/api/v1/auth/login", json=body)
        assert response.status_code in (401, 422)
    body = {**body, "password": PASSWORD, "name": "x", "role": "accountant"}
    assert (await client.post("/api/v1/auth/register", json=body)).status_code == 409


async def test_the_owner_of_the_email_takes_the_account_back(client, google, ali, person):
    """Somebody registered Ali's email with a password and let their own accountant in."""
    spy = await person("spy", "accountant")
    await ali.call("POST", f"/shops/{ali.shop}/accountants", 201, json={"email": spy.email})
    invoice = await ali.upload()

    token = await google("g-1:ali@it.test")
    assert (token["password_removed"], token["user"]["id"]) == (True, ali.id)
    owner = Person(client, token)
    assert (await owner.call("GET", f"/invoices/{invoice['id']}"))["total"] == "38.3"

    await ali.call("GET", "/me", 401)  # the sign-in made before
    await ali.call("GET", f"/invoices/{invoice['id']}", 401)
    await spy.call("GET", f"/invoices/{invoice['id']}", 404)
    login = {"email": ali.email, "password": PASSWORD}
    assert (await client.post("/api/v1/auth/login", json=login)).status_code == 401
    assert (await google("g-1:ali@it.test"))["password_removed"] is False


async def test_an_accountant_who_moves_to_google_keeps_the_shops(client, google, ali, person):
    rana = await person("rana", "accountant")
    await ali.call("POST", f"/shops/{ali.shop}/accountants", 201, json={"email": rana.email})
    moved = Person(client, await google("g-2:rana@it.test"))
    assert len(await moved.call("GET", "/shops?month=2027-01")) == 1


async def test_one_email_is_one_google_account(google):
    await google("g-1:ali@it.test", role="accountant")
    assert (await google("g-9:ali@it.test", 409))["error"]["code"] == "conflict"


async def test_a_double_click_makes_one_account(client, google):
    body = {"id_token": "g-1:ali@it.test", **SHOP}
    answers = await together(*(client.post("/api/v1/auth/google", json=body) for _ in range(4)))
    codes = [a.status_code for a in answers]
    assert codes.count(200) >= 1
    assert set(codes) <= {200, 409}
    ali = Person(client, await google("g-1:ali@it.test"))
    assert len(await ali.call("GET", "/shops?month=2027-01")) == 1


async def test_a_bad_google_token(google):
    assert (await google("nonsense", 401))["error"]["code"] == "unauthorized"


async def test_the_sign_in_page_learns_the_client_id(client):
    from app.core.config import Settings
    from app.core.container import container

    config = await client.get("/api/v1/auth/config")
    assert config.json() == {"google_client_id": "test.apps.googleusercontent.com"}
    before = container.resolve(Settings)
    container.bind_instance(Settings, before.model_copy(update={"GOOGLE_CLIENT_ID": ""}))
    try:
        assert (await client.get("/api/v1/auth/config")).json() == {"google_client_id": None}
    finally:
        container.bind_instance(Settings, before)


async def test_a_deleted_account_is_signed_out(ali):
    from sqlalchemy import text

    from app.core.container import container

    async with container.session_factory() as session, session.begin():
        await session.execute(text("TRUNCATE users CASCADE"))
    await ali.call("GET", f"/shops/{ali.shop}/invoices", 401)
