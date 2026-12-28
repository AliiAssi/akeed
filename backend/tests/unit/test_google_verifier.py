from __future__ import annotations

import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.application.services.google_verifier import GoogleVerifier
from app.core.exceptions import AuthError, GoogleUnavailableError
from tests.unit.test_files_and_gateway import settings

CLIENT = "akeed.apps.googleusercontent.com"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class Keys:
    """Google's public keys, or an error instead."""

    def __init__(self, answer: object = None) -> None:
        self._answer = answer or KEY.public_key()

    def get_signing_key_from_jwt(self, token: str) -> object:
        if isinstance(self._answer, Exception):
            raise self._answer
        jwt.get_unverified_header(token)
        return self._answer


def token(key=KEY, algorithm: str = "RS256", **changes) -> str:
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT,
        "sub": "g-1",
        "email": "Ali@Gmail.com",
        "email_verified": True,
        "name": "Ali",
        "iat": now,
        "exp": now + 3600,
        **changes,
    }
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm=algorithm)


def verifier(answer: object = None, client: str = CLIENT) -> GoogleVerifier:
    return GoogleVerifier(settings(GOOGLE_CLIENT_ID=client), Keys(answer))


async def test_a_real_sign_in():
    person = await verifier().verify(token())
    assert (person.sub, person.email, person.name) == ("g-1", "ali@gmail.com", "Ali")
    assert (await verifier().verify(token(name=None))).name == "ali"


@pytest.mark.parametrize(
    "bad",
    [
        token(key=OTHER_KEY),  # not signed by Google
        token(aud="another-app.apps.googleusercontent.com"),
        token(iss="https://evil.test"),
        token(exp=int(time.time()) - 60),
        token(exp=None),
        token(sub=None),
        token(email=None),
        token(email_verified=False),
        token(email_verified=None),
        token(key="a-shared-secret-of-enough-length-1234", algorithm="HS256"),
        token(key=None, algorithm="none"),
        "not a token",
    ],
)
async def test_anything_else_is_refused(bad):
    with pytest.raises(AuthError):
        await verifier().verify(bad)


async def test_google_down_or_not_set_up_is_not_the_persons_fault():
    with pytest.raises(GoogleUnavailableError):
        await verifier(jwt.PyJWKClientConnectionError("down")).verify(token())
    with pytest.raises(GoogleUnavailableError, match="GOOGLE_CLIENT_ID"):
        await verifier(client="").verify(token())
    with pytest.raises(AuthError):
        await verifier(jwt.PyJWKClientError("no such key")).verify(token())


def test_the_real_key_client_is_used_by_default():
    google = GoogleVerifier(settings(GOOGLE_CLIENT_ID=CLIENT))
    assert google._keys.uri == "https://www.googleapis.com/oauth2/v3/certs"
