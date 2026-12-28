from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

from app.application.dtos.invoice_dto import FlagDTO, InvoiceDTO, InvoiceStatus

Number = Annotated[Decimal, Field(max_digits=18, decimal_places=4)]
# "38.3" and not "38.3000". Still text, so no digit of a long lira amount is lost.
PrintedNumber = Annotated[Decimal, PlainSerializer(lambda n: f"{n.normalize():f}")]


class LineResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    description: str | None
    quantity: PrintedNumber | None
    unit_price: PrintedNumber | None
    discount: PrintedNumber | None
    line_total: PrintedNumber | None


class ValuesResponse(BaseModel):
    """What was read, and what of it is yellow."""

    supplier: str | None
    invoice_number: str | None
    date: dt.date | None
    currency: str | None
    lines: list[LineResponse]
    subtotal: PrintedNumber | None
    tax: PrintedNumber | None
    shipping: PrintedNumber | None
    rounding: PrintedNumber | None
    total: PrintedNumber | None
    total_lbp: PrintedNumber | None
    flags: list[FlagDTO]


class InvoiceResponse(ValuesResponse):
    id: int
    shop_id: int
    status: InvoiceStatus
    failure: str | None
    confirmed: list[str]
    possible_duplicate_of: list[int]
    has_photo: bool
    approved_by: str | None
    approved_at: dt.datetime | None
    created_at: dt.datetime

    @classmethod
    def from_dto(cls, dto: InvoiceDTO) -> InvoiceResponse:
        rest = dto.model_dump(exclude={"values", "photo_key", "photo_type"})
        return cls(**dto.values.model_dump(), **rest, has_photo=dto.photo_key is not None)


class LineRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    description: str | None = Field(default=None, max_length=500)
    quantity: Number | None = None
    unit_price: Number | None = None
    discount: Number | None = None
    line_total: Number | None = None


class EditInvoiceRequest(BaseModel):
    """Send only what changed. `lines`, if sent, replaces all the lines.

    `confirm` answers a question with "yes, this is what the page says": ["line 2", "totals"].
    `not_duplicate_of` answers the duplicate warning with "no, these are different invoices".
    """

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    supplier: str | None = Field(default=None, min_length=1, max_length=300)
    invoice_number: str | None = Field(default=None, min_length=1, max_length=100)
    date: dt.date | None = None
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    lines: list[LineRequest] | None = Field(default=None, max_length=500)
    subtotal: Number | None = None
    tax: Number | None = None
    shipping: Number | None = None
    rounding: Number | None = None
    total: Number | None = None
    total_lbp: Number | None = None
    confirm: set[str] = set()
    not_duplicate_of: set[int] = set()

    def changes(self) -> dict:
        sent = self.model_dump(exclude_unset=True, exclude={"confirm", "not_duplicate_of"})
        if "lines" in sent:
            sent["lines"] = [line.model_dump() for line in self.lines or []]
        return sent
