from __future__ import annotations

import datetime as dt
from decimal import Decimal
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel

FlagReason = Literal["reads_differ", "maths", "unreadable"]


class InvoiceStatus(StrEnum):
    READING = "reading"  # the AI is working on it
    FAILED = "failed"  # the AI could not read it: read again, or type the values
    NEEDS_CHECK = "needs_check"  # something is yellow
    READY = "ready"  # nothing is yellow, waiting for a person to approve
    APPROVED = "approved"


class LineDTO(BaseModel):
    description: str | None = None
    quantity: Decimal | None = None
    unit_price: Decimal | None = None
    discount: Decimal | None = None
    line_total: Decimal | None = None


class InvoiceValuesDTO(BaseModel):
    """What is written on the invoice. None means "not known", never "not printed"."""

    supplier: str | None = None
    invoice_number: str | None = None
    date: dt.date | None = None
    currency: str | None = None
    lines: list[LineDTO] = []
    subtotal: Decimal | None = None
    tax: Decimal | None = None
    shipping: Decimal | None = None
    rounding: Decimal | None = None
    total: Decimal | None = None
    total_lbp: Decimal | None = None


class FlagDTO(BaseModel):
    """One yellow part: "date", "totals", "line 2", "line list"..."""

    part: str
    reasons: list[FlagReason]
    # what the second read saw, to offer as a choice
    other_values: dict[str, float | str] = {}


class ReadingDTO(BaseModel):
    """The AI service's answer."""

    values: InvoiceValuesDTO
    flags: list[FlagDTO]
    model: str
    raw: dict[str, Any]


class InvoiceStateDTO(BaseModel):
    """The part of an invoice that changes when a person works on it."""

    values: InvoiceValuesDTO
    flags: list[FlagDTO]
    confirmed: list[str] = []


class InvoiceDTO(InvoiceStateDTO):
    id: int
    shop_id: int
    status: InvoiceStatus
    failure: str | None = None
    photo_key: str | None = None
    photo_type: str | None = None
    # Other invoices of this shop that look like the same one, until a person says they are not
    possible_duplicate_of: list[int] = []
    approved_by: str | None = None
    approved_at: dt.datetime | None = None
    created_at: dt.datetime


class InvoicePageDTO(BaseModel):
    items: list[InvoiceDTO]
    total: int
