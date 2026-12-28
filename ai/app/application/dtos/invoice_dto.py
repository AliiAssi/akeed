from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

# reads_differ: the two reads gave different values
# maths:        the numbers do not add up
# unreadable:   the model could not read the value
FlagReason = Literal["reads_differ", "maths", "unreadable"]


class LineDTO(BaseModel):
    description: str | None = None
    quantity: float | None = None
    unit_price: float | None = None
    discount: float | None = None
    line_total: float | None = None


class InvoiceDTO(BaseModel):
    """One read of an invoice. None always means "could not be read", never "not printed"."""

    supplier: str | None = None
    invoice_number: str | None = None
    date: str | None = None
    currency: str | None = None
    lines: list[LineDTO] = []
    subtotal: float | None = None
    tax: float | None = None
    shipping: float | None = None
    rounding: float | None = None
    total: float | None = None
    total_lbp: float | None = None


class ReadingDTO(BaseModel):
    invoice: InvoiceDTO
    # part of the invoice ("date", "totals", "line 2", "line list"...) -> why it is in doubt
    flags: dict[str, list[FlagReason]]
    # what the second read saw where it differs, to offer as a choice: {"line 2": {"quantity": 9}}
    other_values: dict[str, dict[str, float | str]] = {}
    model: str
    seconds: float
    tokens: int
