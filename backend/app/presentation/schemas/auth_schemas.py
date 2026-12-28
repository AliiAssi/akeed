from __future__ import annotations

from datetime import datetime
from typing import Annotated, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from app.application.dtos.user_dto import TokenDTO, UserDTO, UserRole
from app.presentation.schemas.common import Email


# bcrypt reads 72 bytes at most, and one Arabic letter takes two.
def _fits_bcrypt(value: str) -> str:
    if len(value.encode("utf-8")) > 72:
        raise ValueError("the password is too long")
    return value


class RegisterRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    email: Email
    password: Annotated[str, Field(min_length=8), AfterValidator(_fits_bcrypt)]
    name: str = Field(min_length=1, max_length=120)
    role: UserRole
    shop_name: str | None = Field(default=None, min_length=1, max_length=120)

    @model_validator(mode="after")
    def _a_shop_has_a_name(self) -> Self:
        if self.role == UserRole.SHOP and not self.shop_name:
            raise ValueError("shop_name is required for a shop")
        return self


class GoogleRequest(BaseModel):
    """`role` (and `shop_name` for a shop) only the first time, after the answer `signup_needed`."""

    model_config = ConfigDict(str_strip_whitespace=True)

    id_token: str = Field(min_length=1, max_length=8000)
    role: UserRole | None = None
    shop_name: str | None = Field(default=None, min_length=1, max_length=120)

    @model_validator(mode="after")
    def _a_shop_has_a_name(self) -> Self:
        if self.role == UserRole.SHOP and not self.shop_name:
            raise ValueError("shop_name is required for a shop")
        return self


class AuthConfigResponse(BaseModel):
    """What the sign-in page needs. No Google client ID: hide the Google button."""

    google_client_id: str | None


class LoginRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    email: Email
    password: str = Field(min_length=1, max_length=200)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    name: str
    role: UserRole
    created_at: datetime

    @classmethod
    def from_dto(cls, dto: UserDTO) -> UserResponse:
        return cls.model_validate(dto)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    expires_in: int
    user: UserResponse
    # True once, when a password account becomes a Google account: its accountants are removed too
    password_removed: bool

    @classmethod
    def from_dto(cls, dto: TokenDTO) -> TokenResponse:
        return cls(**dto.model_dump(exclude={"user"}), user=UserResponse.from_dto(dto.user))
