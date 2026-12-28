from __future__ import annotations

import datetime as dt

from pydantic import BaseModel

from app.application.dtos.invoice_dto import FlagDTO, InvoiceValuesDTO


class GuestDTO(BaseModel):
    """Someone trying the tool without an account."""

    browser: str
    ip: str


class GuestStatusDTO(BaseModel):
    samples: list[int]
    reads_left: int
    reads_per_day: int
    # Guests used up today's reads: samples still show a saved reading, own photos must wait
    samples_only: bool
    resets_at: dt.datetime


class GuestReadingDTO(BaseModel):
    """Shown once and never stored."""

    values: InvoiceValuesDTO
    flags: list[FlagDTO]
    # True: not read just now, but the reading we kept of this sample
    saved: bool
    reads_left: int
