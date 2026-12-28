from __future__ import annotations

import asyncio
import logging

import jwt
from jwt import PyJWKClient

from app.application.dtos.user_dto import GoogleIdentityDTO
from app.application.iservices.igoogle_verifier import IGoogleVerifier
from app.core.config import Settings
from app.core.exceptions import AuthError, GoogleUnavailableError

logger = logging.getLogger(__name__)

_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs"
_ISSUERS = ["accounts.google.com", "https://accounts.google.com"]


class GoogleVerifier(IGoogleVerifier):
    """Checks the token the "Continue with Google" button gives to the browser."""

    def __init__(self, settings: Settings, keys: PyJWKClient | None = None) -> None:
        self._client_id = settings.GOOGLE_CLIENT_ID
        # Google's public keys, kept for an hour
        self._keys = keys or PyJWKClient(_KEYS_URL, lifespan=3600, timeout=5)

    async def verify(self, id_token: str) -> GoogleIdentityDTO:
        if not self._client_id:
            raise GoogleUnavailableError("Google sign-in is not set up (GOOGLE_CLIENT_ID)")
        try:
            key = await asyncio.to_thread(self._keys.get_signing_key_from_jwt, id_token)
            claims = jwt.decode(
                id_token,
                key,
                algorithms=["RS256"],
                audience=self._client_id,
                issuer=_ISSUERS,
                leeway=30,
                options={"require": ["exp", "iat", "aud", "iss", "sub"]},
            )
        except jwt.PyJWKClientConnectionError as exc:
            logger.warning("Google's keys could not be fetched: %s", exc)
            raise GoogleUnavailableError("Google cannot be reached right now") from exc
        except (jwt.InvalidTokenError, jwt.PyJWKClientError) as exc:
            raise AuthError("This Google sign-in is not valid") from exc

        email = str(claims.get("email") or "").strip().lower()
        if not email or claims.get("email_verified") not in (True, "true"):
            raise AuthError("Google has not verified this email")
        name = str(claims.get("name") or "").strip() or email.split("@")[0]
        return GoogleIdentityDTO(sub=claims["sub"], email=email, name=name[:120])
