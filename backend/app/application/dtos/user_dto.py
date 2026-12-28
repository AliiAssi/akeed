from __future__ import annotations

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel


class UserRole(StrEnum):
    SHOP = "shop"
    ACCOUNTANT = "accountant"


class UserDTO(BaseModel):
    id: int
    email: str
    name: str
    role: UserRole
    created_at: datetime
    # Raised to end every sign-in made before
    token_version: int = 0


class UserCredentialsDTO(BaseModel):
    user: UserDTO
    password_hash: str | None  # None: signs in with Google
    google_sub: str | None


class GoogleIdentityDTO(BaseModel):
    """Who Google says this is. `sub` never changes, the email can."""

    sub: str
    email: str
    name: str


class TokenDTO(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserDTO
    # A password account became a Google account just now
    password_removed: bool = False
