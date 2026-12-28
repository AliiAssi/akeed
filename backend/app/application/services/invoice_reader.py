from __future__ import annotations

import logging

from app.application.dtos.invoice_dto import InvoiceStateDTO, InvoiceStatus
from app.application.iservices.iai_gateway import IAIGateway
from app.application.iservices.iinvoice_reader import IInvoiceReader
from app.core.container import ScopeFactory
from app.core.exceptions import ReadingFailedError
from app.infrastructure.irepositories.iinvoice_repository import IInvoiceRepository
from app.infrastructure.storage.ifile_storage import IFileStorage

logger = logging.getLogger(__name__)


class InvoiceReader(IInvoiceReader):
    """Runs after the upload is answered: reading takes many seconds and nobody should wait.

    The database is not held open while the AI works: look up, let go, ask, then save.
    """

    def __init__(self, gateway: IAIGateway, files: IFileStorage, scopes: ScopeFactory) -> None:
        self._gateway = gateway
        self._files = files
        self._scopes = scopes

    async def read(self, invoice_id: int) -> None:
        try:
            await self._read(invoice_id)
        except ReadingFailedError as exc:
            # A bad file is the uploader's problem and is shown to them. The rest is ours.
            level = logging.INFO if exc.reason == "bad_file" else logging.WARNING
            logger.log(level, "invoice %s could not be read: %s", invoice_id, exc.reason)
            await self._fail(invoice_id, exc.reason)
        except Exception:
            logger.exception("invoice %s: unexpected error while reading", invoice_id)
            await self._fail(invoice_id, "internal_error")

    async def _read(self, invoice_id: int) -> None:
        async with self._scopes.open() as scope:
            invoice = await scope.resolve(IInvoiceRepository).get(invoice_id)
        if invoice is None or invoice.status != InvoiceStatus.READING:
            return
        photo = await self._files.read(invoice.photo_key) if invoice.photo_key else None
        if photo is None:
            raise ReadingFailedError("photo_missing")

        reading = await self._gateway.read_invoice(photo)

        async with self._scopes.open() as scope:
            invoices = scope.resolve(IInvoiceRepository)
            invoice = await invoices.get(invoice_id, lock=True)
            if invoice is not None and invoice.status == InvoiceStatus.READING:
                state = InvoiceStateDTO(values=reading.values, flags=reading.flags)
                await invoices.save_reading(invoice_id, state, reading.model, reading.raw)

    async def _fail(self, invoice_id: int, reason: str) -> None:
        async with self._scopes.open() as scope:
            invoices = scope.resolve(IInvoiceRepository)
            invoice = await invoices.get(invoice_id, lock=True)
            if invoice is not None and invoice.status == InvoiceStatus.READING:
                await invoices.set_status(invoice_id, InvoiceStatus.FAILED, failure=reason)

    # When the service stops in the middle of a read, nobody would ever finish it.
    async def fail_interrupted(self) -> int:
        async with self._scopes.open() as scope:
            return await scope.resolve(IInvoiceRepository).fail_all_reading("interrupted")
