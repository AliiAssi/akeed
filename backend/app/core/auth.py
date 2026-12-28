from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from app.core.exceptions import AuthError


@dataclass(frozen=True)
class AuthenticatedUser:
    id: int
    role: str
    token_version: int


def hash_password(password: str, rounds: int = 12) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds)).decode("utf-8")


def verify_password(password: str, password_hash: str | None) -> bool:
    if password_hash is None:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(
    user_id: int, role: str, token_version: int, *, secret: str, expires_minutes: int
) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "role": role,
        "ver": token_version,
        "iat": now,
        "exp": now + timedelta(minutes=expires_minutes),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def create_guest_token(browser: str, *, secret: str, expires_days: int = 30) -> str:
    payload = {"guest": browser, "exp": datetime.now(UTC) + timedelta(days=expires_days)}
    return jwt.encode(payload, secret, algorithm="HS256")


def decode_guest_token(token: str, *, secret: str) -> str | None:
    """Only recognises a browser, so that its reads can be counted. It opens nothing."""
    try:
        browser = jwt.decode(token, secret, algorithms=["HS256"]).get("guest")
    except jwt.InvalidTokenError:
        return None
    return browser if isinstance(browser, str) else None


def decode_access_token(token: str, *, secret: str) -> AuthenticatedUser:
    try:
        payload = jwt.decode(token, secret, algorithms=["HS256"])
        return AuthenticatedUser(
            id=int(payload["sub"]), role=str(payload["role"]), token_version=int(payload["ver"])
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("Token has expired") from exc
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError) as exc:
        raise AuthError("Invalid authentication token") from exc
