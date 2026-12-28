from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date
from typing import Any

from app.application.dtos.invoice_dto import InvoiceDTO, InvoicePageDTO, InvoiceStatus


class IInvoiceService(ABC):
    @abstractmethod
    async def upload(self, user_id: int, shop_id: int, data: bytes) -> InvoiceDTO: ...

    @abstractmethod
    async def list_invoices(
        self,
        user_id: int,
        shop_id: int,
        *,
        month: date | None,
        status: InvoiceStatus | None,
        page: int,
        page_size: int,
    ) -> InvoicePageDTO: ...

    @abstractmethod
    async def get(self, user_id: int, invoice_id: int) -> InvoiceDTO: ...

    @abstractmethod
    async def edit(
        self,
        user_id: int,
        invoice_id: int,
        changes: dict[str, Any],
        confirm: set[str],
        not_duplicate_of: set[int],
    ) -> InvoiceDTO: ...

    @abstractmethod
    async def approve(self, user_id: int, invoice_id: int) -> InvoiceDTO: ...

    @abstractmethod
    async def reopen(self, user_id: int, invoice_id: int) -> InvoiceDTO: ...

    @abstractmethod
    async def read_again(self, user_id: int, invoice_id: int) -> InvoiceDTO: ...

    @abstractmethod
    async def photo(self, user_id: int, invoice_id: int) -> tuple[bytes, str]: ...

    @abstractmethod
    async def delete_photo(self, user_id: int, invoice_id: int) -> InvoiceDTO: ...

    @abstractmethod
    async def delete(self, user_id: int, invoice_id: int) -> None: ...
