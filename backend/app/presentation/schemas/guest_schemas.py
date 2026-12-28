from __future__ import annotations

import datetime as dt

from pydantic import BaseModel

from app.application.dtos.guest_dto import GuestReadingDTO
from app.presentation.schemas.invoice_schemas import ValuesResponse


class GuestResponse(BaseModel):
    # Keep it in the browser and send it back as X-Guest-Token
    guest_token: str
    samples: list[int]
    reads_left: int
    reads_per_day: int
    samples_only: bool
    resets_at: dt.datetime


class GuestReadingResponse(ValuesResponse):
    saved: bool
    reads_left: int

    @classmethod
    def from_dto(cls, dto: GuestReadingDTO) -> GuestReadingResponse:
        return cls(**dto.values.model_dump(), **dto.model_dump(exclude={"values"}))
