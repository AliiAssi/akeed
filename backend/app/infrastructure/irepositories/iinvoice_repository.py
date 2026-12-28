from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date
from typing import Any

from app.application.dtos.invoice_dto import (
    InvoiceDTO,
    InvoicePageDTO,
    InvoiceStateDTO,
    InvoiceStatus,
)


class IInvoiceRepository(ABC):
    @abstractmethod
    async def create(
        self, shop_id: int, uploaded_by: int, photo_key: str, photo_type: str
    ) -> InvoiceDTO: ...

    @abstractmethod
    async def get(self, invoice_id: int, *, lock: bool = False) -> InvoiceDTO | None: ...

    @abstractmethod
    async def search(
        self,
        shop_id: int,
        *,
        month: date | None = None,
        status: InvoiceStatus | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> InvoicePageDTO: ...

    @abstractmethod
    async def save_reading(
        self, invoice_id: int, state: InvoiceStateDTO, model: str, raw: dict[str, Any]
    ) -> None: ...

    @abstractmethod
    async def save_state(self, invoice_id: int, state: InvoiceStateDTO) -> None: ...

    @abstractmethod
    async def set_status(
        self,
        invoice_id: int,
        status: InvoiceStatus,
        *,
        failure: str | None = None,
        approved_by: int | None = None,
    ) -> None: ...

    @abstractmethod
    async def approved_duplicates(self, invoice_id: int) -> list[int]:
        """The approved invoices that look like this one."""

    @abstractmethod
    async def save_not_duplicate(self, invoice_id: int, other_ids: set[int]) -> None: ...

    @abstractmethod
    async def fail_all_reading(self, failure: str) -> int: ...

    @abstractmethod
    async def clear_photo(self, invoice_id: int) -> None: ...

    @abstractmethod
    async def delete(self, invoice_id: int) -> None: ...
