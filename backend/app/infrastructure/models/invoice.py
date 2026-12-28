from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, Numeric, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.application.dtos.invoice_dto import InvoiceStatus
from app.infrastructure.database.base import Base
from app.infrastructure.models.user import User

# Long enough for lira, and 4 decimals so that no printed number is ever rounded by us.
_NUMBER = Numeric(18, 4)


class Invoice(Base):
    __tablename__ = "invoices"

    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    uploaded_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[InvoiceStatus] = mapped_column(
        Enum(InvoiceStatus, name="invoice_status", values_callable=lambda e: [m.value for m in e])
    )
    failure: Mapped[str | None] = mapped_column(String(40))
    photo_key: Mapped[str | None] = mapped_column(String(64))
    photo_type: Mapped[str | None] = mapped_column(String(40))

    supplier: Mapped[str | None] = mapped_column(Text)
    invoice_number: Mapped[str | None] = mapped_column(Text)
    date: Mapped[dt.date | None]
    currency: Mapped[str | None] = mapped_column(String(3))
    subtotal: Mapped[Decimal | None] = mapped_column(_NUMBER)
    tax: Mapped[Decimal | None] = mapped_column(_NUMBER)
    shipping: Mapped[Decimal | None] = mapped_column(_NUMBER)
    rounding: Mapped[Decimal | None] = mapped_column(_NUMBER)
    total: Mapped[Decimal | None] = mapped_column(_NUMBER)
    total_lbp: Mapped[Decimal | None] = mapped_column(_NUMBER)

    flags: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'"))
    confirmed: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'"))
    # Invoices that look the same, but a person said they are not
    not_duplicate_of: Mapped[list[int]] = mapped_column(JSONB, server_default=text("'[]'"))
    # What the AI read before any person changed it, to measure how often it is really wrong.
    ai_reading: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    ai_model: Mapped[str | None] = mapped_column(String(100))

    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    lines: Mapped[list[InvoiceLine]] = relationship(
        cascade="all, delete-orphan", order_by="InvoiceLine.position", lazy="selectin"
    )
    approver: Mapped[User | None] = relationship(
        foreign_keys=[approved_by], lazy="selectin", viewonly=True
    )


class InvoiceLine(Base):
    __tablename__ = "invoice_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int] = mapped_column(
        ForeignKey("invoices.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    description: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[Decimal | None] = mapped_column(_NUMBER)
    unit_price: Mapped[Decimal | None] = mapped_column(_NUMBER)
    discount: Mapped[Decimal | None] = mapped_column(_NUMBER)
    line_total: Mapped[Decimal | None] = mapped_column(_NUMBER)
