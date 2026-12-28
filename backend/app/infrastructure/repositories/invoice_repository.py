from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, Date, and_, cast, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.application.dtos.invoice_dto import (
    FlagDTO,
    InvoiceDTO,
    InvoicePageDTO,
    InvoiceStateDTO,
    InvoiceStatus,
    InvoiceValuesDTO,
    LineDTO,
)
from app.infrastructure.irepositories.iinvoice_repository import IInvoiceRepository
from app.infrastructure.models.invoice import Invoice, InvoiceLine

_VALUES = [key for key in InvoiceValuesDTO.model_fields if key != "lines"]


def in_month(month: date) -> ColumnElement[bool]:
    """By the date on the invoice, or the day it arrived while that date is not known."""
    day = func.coalesce(Invoice.date, cast(Invoice.created_at, Date))
    after = date(month.year + month.month // 12, month.month % 12 + 1, 1)
    return (day >= month.replace(day=1)) & (day < after)


def _number_key(number: Any) -> ColumnElement[str]:
    """INV-٠٤١٧ and 417 are the same invoice number. NULL, which equals nothing, if no digits."""
    digits = func.translate(number, "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
    return func.nullif(func.ltrim(func.regexp_replace(digits, "[^0-9]", "", "g"), "0"), "")


def _name_key(name: Any) -> ColumnElement[str]:
    """شركة الأمل and شركه الامل are the same name. The marks after ى are removed."""
    return func.nullif(func.translate(func.lower(name), "أإآةى .,-_'\"()ـًٌٍَُِّْ", "اااهي"), "")


def _looks_like(a: Any, b: Any) -> ColumnElement[bool]:
    """The same total, and either the same number or the same supplier on the same day."""
    same_number = _number_key(a.invoice_number) == _number_key(b.invoice_number)
    same_visit = and_(_name_key(a.supplier) == _name_key(b.supplier), a.date == b.date)
    return and_(
        a.shop_id == b.shop_id,
        a.id != b.id,
        a.total == b.total,
        a.currency == b.currency,
        or_(same_number, same_visit),
        ~a.not_duplicate_of.contains(func.to_jsonb(b.id)),
        ~b.not_duplicate_of.contains(func.to_jsonb(a.id)),
    )


class InvoiceRepository(IInvoiceRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def _to_dtos(self, rows: list[Invoice]) -> list[InvoiceDTO]:
        duplicates = await self._duplicates([row.id for row in rows])
        return [self._to_dto(row, duplicates[row.id]) for row in rows]

    async def _duplicates(
        self, ids: list[int], status: InvoiceStatus | None = None
    ) -> dict[int, list[int]]:
        other = aliased(Invoice)
        query = select(Invoice.id, other.id).join(other, _looks_like(Invoice, other))
        query = query.where(Invoice.id.in_(ids)).order_by(other.id)
        if status is not None:
            query = query.where(other.status == status)
        found: dict[int, list[int]] = defaultdict(list)
        for invoice_id, other_id in await self._session.execute(query):
            found[invoice_id].append(other_id)
        return found

    @staticmethod
    def _to_dto(row: Invoice, duplicates: list[int]) -> InvoiceDTO:
        lines = [LineDTO(**{k: getattr(x, k) for k in LineDTO.model_fields}) for x in row.lines]
        return InvoiceDTO(
            id=row.id,
            shop_id=row.shop_id,
            status=row.status,
            values=InvoiceValuesDTO(lines=lines, **{k: getattr(row, k) for k in _VALUES}),
            flags=[FlagDTO.model_validate(flag) for flag in row.flags],
            confirmed=row.confirmed,
            failure=row.failure,
            photo_key=row.photo_key,
            photo_type=row.photo_type,
            possible_duplicate_of=duplicates,
            approved_by=row.approver.name if row.approver else None,
            approved_at=row.approved_at,
            created_at=row.created_at,
        )

    async def _row(self, invoice_id: int, *, lock: bool = False) -> Invoice | None:
        query = select(Invoice).where(Invoice.id == invoice_id)
        if lock:
            query = query.with_for_update()
        return await self._session.scalar(query.execution_options(populate_existing=True))

    async def create(
        self, shop_id: int, uploaded_by: int, photo_key: str, photo_type: str
    ) -> InvoiceDTO:
        row = Invoice(
            shop_id=shop_id,
            uploaded_by=uploaded_by,
            status=InvoiceStatus.READING,
            photo_key=photo_key,
            photo_type=photo_type,
        )
        self._session.add(row)
        await self._session.flush()
        created = await self.get(row.id)
        assert created is not None
        return created

    async def get(self, invoice_id: int, *, lock: bool = False) -> InvoiceDTO | None:
        row = await self._row(invoice_id, lock=lock)
        return (await self._to_dtos([row]))[0] if row else None

    async def search(
        self,
        shop_id: int,
        *,
        month: date | None = None,
        status: InvoiceStatus | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> InvoicePageDTO:
        where = [Invoice.shop_id == shop_id]
        if month is not None:
            where.append(in_month(month))
        if status is not None:
            where.append(Invoice.status == status)
        total = await self._session.scalar(select(func.count(Invoice.id)).where(*where))
        rows = await self._session.scalars(
            select(Invoice)
            .where(*where)
            .order_by(Invoice.date.nulls_last(), Invoice.id)
            .limit(limit)
            .offset(offset)
        )
        return InvoicePageDTO(items=await self._to_dtos(list(rows)), total=total or 0)

    async def save_reading(
        self, invoice_id: int, state: InvoiceStateDTO, model: str, raw: dict[str, Any]
    ) -> None:
        await self.save_state(invoice_id, state)
        await self._session.execute(
            update(Invoice).where(Invoice.id == invoice_id).values(ai_model=model, ai_reading=raw)
        )

    async def save_state(self, invoice_id: int, state: InvoiceStateDTO) -> None:
        row = await self._row(invoice_id)
        assert row is not None
        for key in _VALUES:
            setattr(row, key, getattr(state.values, key))
        row.lines = [
            InvoiceLine(position=i, **line.model_dump())
            for i, line in enumerate(state.values.lines, 1)
        ]
        row.flags = [flag.model_dump() for flag in state.flags]
        row.confirmed = state.confirmed
        row.status = InvoiceStatus.NEEDS_CHECK if state.flags else InvoiceStatus.READY
        row.failure = None
        await self._session.flush()

    async def set_status(
        self,
        invoice_id: int,
        status: InvoiceStatus,
        *,
        failure: str | None = None,
        approved_by: int | None = None,
    ) -> None:
        await self._session.execute(
            update(Invoice)
            .where(Invoice.id == invoice_id)
            .values(
                status=status,
                failure=failure,
                approved_by=approved_by,
                approved_at=func.now() if approved_by is not None else None,
            )
        )

    async def approved_duplicates(self, invoice_id: int) -> list[int]:
        return (await self._duplicates([invoice_id], InvoiceStatus.APPROVED))[invoice_id]

    async def save_not_duplicate(self, invoice_id: int, other_ids: set[int]) -> None:
        row = await self._row(invoice_id)
        assert row is not None
        row.not_duplicate_of = sorted({*row.not_duplicate_of, *other_ids})
        await self._session.flush()

    async def fail_all_reading(self, failure: str) -> int:
        result = await self._session.execute(
            update(Invoice)
            .where(Invoice.status == InvoiceStatus.READING)
            .values(status=InvoiceStatus.FAILED, failure=failure)
        )
        return result.rowcount

    async def clear_photo(self, invoice_id: int) -> None:
        await self._session.execute(
            update(Invoice).where(Invoice.id == invoice_id).values(photo_key=None, photo_type=None)
        )

    async def delete(self, invoice_id: int) -> None:
        await self._session.execute(delete(Invoice).where(Invoice.id == invoice_id))
