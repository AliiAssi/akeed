from __future__ import annotations

from pydantic import BaseModel

from app.application.dtos.shop_dto import ShopMonthDTO
from app.presentation.schemas.common import Email


class ShopResponse(BaseModel):
    id: int
    name: str
    received: int
    approved: int
    to_check: int

    @classmethod
    def from_dto(cls, dto: ShopMonthDTO) -> ShopResponse:
        return cls(**dto.model_dump(), to_check=dto.to_check)


class AddAccountantRequest(BaseModel):
    email: Email
