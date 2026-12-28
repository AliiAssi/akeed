from __future__ import annotations

import asyncio
from datetime import date

from app.application.dtos.invoice_dto import InvoiceStatus
from app.application.iservices.iexport_service import IExportService
from app.application.services.invoices.workbook import month_workbook
from app.core.exceptions import NotFoundError
from app.infrastructure.irepositories.iinvoice_repository import IInvoiceRepository
from app.infrastructure.irepositories.ishop_repository import IShopRepository


class ExportService(IExportService):
    def __init__(self, invoices: IInvoiceRepository, shops: IShopRepository) -> None:
        self._invoices = invoices
        self._shops = shops

    async def export_month(self, user_id: int, shop_id: int, month: date) -> tuple[str, bytes]:
        shop = await self._shops.get_for_user(shop_id, user_id)
        if shop is None:
            raise NotFoundError("Shop not found")
        found = await self._invoices.search(shop_id, month=month, status=InvoiceStatus.APPROVED)
        workbook = await asyncio.to_thread(month_workbook, found.items, month)
        return f"{shop.name} {month:%B %Y}.xlsx", workbook
