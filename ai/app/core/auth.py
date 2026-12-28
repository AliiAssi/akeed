from __future__ import annotations

import hmac

from fastapi import Header

from app.core.config import Settings
from app.core.container import container
from app.core.exceptions import AuthError


async def require_internal_key(x_internal_key: str = Header(default="")) -> None:
    expected = container.resolve(Settings).INTERNAL_API_KEY
    if not hmac.compare_digest(x_internal_key.encode(), expected.encode()):
        raise AuthError("invalid or missing internal API key")
