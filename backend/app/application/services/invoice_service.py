from __future__ import annotations

import logging
from datetime import date
from typing import Any

from app.application.dtos.invoice_dto import (
    InvoiceDTO,
    InvoicePageDTO,
    InvoiceStatus,
    InvoiceValuesDTO,
)
from app.application.iservices.iinvoice_service import IInvoiceService
from app.application.services.invoices.checks import apply_edit, missing_values
from app.application.services.invoices.files import file_type
from app.core.exceptions import (
    ConflictError,
    InvalidChangeError,
    MissingValuesError,
    NotFoundError,
    OpenQuestionsError,
    PossibleDuplicateError,
)
from app.infrastructure.irepositories.iinvoice_repository import IInvoiceRepository
from app.infrastructure.irepositories.ishop_repository import IShopRepository
from app.infrastructure.storage.ifile_storage import IFileStorage

logger = logging.getLogger(__name__)


class InvoiceService(IInvoiceService):
    def __init__(
        self, invoices: IInvoiceRepository, shops: IShopRepository, files: IFileStorage
    ) -> None:
        self._invoices = invoices
        self._shops = shops
        self._files = files

    async def upload(self, user_id: int, shop_id: int, data: bytes) -> InvoiceDTO:
        await self._check_shop(user_id, shop_id)
        photo_type = file_type(data)
        photo_key = await self._files.save(data)
        return await self._invoices.create(shop_id, user_id, photo_key, photo_type)

    async def list_invoices(
        self,
        user_id: int,
        shop_id: int,
        *,
        month: date | None,
        status: InvoiceStatus | None,
        page: int,
        page_size: int,
    ) -> InvoicePageDTO:
        await self._check_shop(user_id, shop_id)
        return await self._invoices.search(
            shop_id, month=month, status=status, limit=page_size, offset=(page - 1) * page_size
        )

    async def get(self, user_id: int, invoice_id: int) -> InvoiceDTO:
        return await self._find(user_id, invoice_id)

    async def edit(
        self,
        user_id: int,
        invoice_id: int,
        changes: dict[str, Any],
        confirm: set[str],
        not_duplicate_of: set[int],
    ) -> InvoiceDTO:
        invoice = await self._find(user_id, invoice_id, lock=True)
        self._must_be_open(invoice)
        if changes or confirm:
            values = InvoiceValuesDTO.model_validate({**invoice.values.model_dump(), **changes})
            await self._invoices.save_state(invoice_id, apply_edit(invoice, values, confirm))
        if not_duplicate_of:
            # Only what the person was shown: a copy that arrives later is a new question.
            unknown = sorted(not_duplicate_of - set(invoice.possible_duplicate_of))
            if unknown:
                raise InvalidChangeError("These do not look like duplicates", details=unknown)
            await self._invoices.save_not_duplicate(invoice_id, not_duplicate_of)
        return await self._find(user_id, invoice_id)

    # The promise of the product: nothing in doubt is ever saved without a person deciding.
    async def approve(self, user_id: int, invoice_id: int) -> InvoiceDTO:
        invoice = await self._find(user_id, invoice_id, lock=True)
        if invoice.status == InvoiceStatus.FAILED:
            raise ConflictError("This invoice was not read yet: read it again or type its values")
        self._must_be_open(invoice)
        if invoice.flags:
            raise OpenQuestionsError(
                "Some values are still in doubt", details=[flag.part for flag in invoice.flags]
            )
        missing = missing_values(invoice.values)
        if missing:
            raise MissingValuesError("Some values are missing", details=missing)
        # One approval at a time per shop, so two copies cannot both slip through.
        await self._shops.lock(invoice.shop_id)
        copies = await self._invoices.approved_duplicates(invoice_id)
        if copies:
            raise PossibleDuplicateError("This invoice looks already approved", details=copies)
        await self._invoices.set_status(invoice_id, InvoiceStatus.APPROVED, approved_by=user_id)
        logger.info("invoice %s approved by user %s", invoice_id, user_id)
        return await self._find(user_id, invoice_id)

    async def reopen(self, user_id: int, invoice_id: int) -> InvoiceDTO:
        invoice = await self._find(user_id, invoice_id, lock=True)
        if invoice.status != InvoiceStatus.APPROVED:
            raise ConflictError("Only an approved invoice can be reopened")
        await self._invoices.set_status(invoice_id, InvoiceStatus.READY)
        logger.info("invoice %s reopened by user %s", invoice_id, user_id)
        return await self._find(user_id, invoice_id)

    # Only after a failure, so that it can never wipe what a person already checked.
    async def read_again(self, user_id: int, invoice_id: int) -> InvoiceDTO:
        invoice = await self._find(user_id, invoice_id, lock=True)
        if invoice.status != InvoiceStatus.FAILED:
            raise ConflictError("Only an invoice that could not be read can be read again")
        if invoice.photo_key is None:
            raise ConflictError("The photo of this invoice was deleted")
        await self._invoices.set_status(invoice_id, InvoiceStatus.READING)
        return await self._find(user_id, invoice_id)

    async def photo(self, user_id: int, invoice_id: int) -> tuple[bytes, str]:
        invoice = await self._find(user_id, invoice_id)
        data = await self._files.read(invoice.photo_key) if invoice.photo_key else None
        if data is None or invoice.photo_type is None:
            raise NotFoundError("This invoice has no photo")
        return data, invoice.photo_type

    async def delete_photo(self, user_id: int, invoice_id: int) -> InvoiceDTO:
        invoice = await self._find(user_id, invoice_id, lock=True)
        if invoice.status == InvoiceStatus.READING:
            raise ConflictError("This invoice is being read right now")
        await self._invoices.clear_photo(invoice_id)
        if invoice.photo_key:
            await self._files.delete(invoice.photo_key)
        return await self._find(user_id, invoice_id)

    async def delete(self, user_id: int, invoice_id: int) -> None:
        invoice = await self._find(user_id, invoice_id, lock=True)
        self._must_be_open(invoice)
        await self._invoices.delete(invoice_id)
        if invoice.photo_key:
            await self._files.delete(invoice.photo_key)

    @staticmethod
    def _must_be_open(invoice: InvoiceDTO) -> None:
        if invoice.status == InvoiceStatus.READING:
            raise ConflictError("This invoice is being read right now")
        if invoice.status == InvoiceStatus.APPROVED:
            raise ConflictError("This invoice is approved: reopen it first")

    async def _check_shop(self, user_id: int, shop_id: int) -> None:
        if await self._shops.get_for_user(shop_id, user_id) is None:
            raise NotFoundError("Shop not found")

    # 404 and not 403, so the ids of other shops' invoices don't leak.
    async def _find(self, user_id: int, invoice_id: int, *, lock: bool = False) -> InvoiceDTO:
        invoice = await self._invoices.get(invoice_id, lock=lock)
        if invoice is None or await self._shops.get_for_user(invoice.shop_id, user_id) is None:
            raise NotFoundError("Invoice not found")
        return invoice
