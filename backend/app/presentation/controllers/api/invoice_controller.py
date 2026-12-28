from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, Response, UploadFile

from app.application.dtos.invoice_dto import InvoiceStatus
from app.application.iservices.iinvoice_reader import IInvoiceReader
from app.application.iservices.iinvoice_service import IInvoiceService
from app.core.auth import AuthenticatedUser
from app.core.container import Injected, InjectedScopes, ScopeFactory, container
from app.presentation.guards import get_current_user
from app.presentation.schemas.common import Month, Page
from app.presentation.schemas.invoice_schemas import EditInvoiceRequest, InvoiceResponse
from app.presentation.uploads import read_upload

router = APIRouter(tags=["invoices"])


# These two open their own short scope: the invoice must be committed before the reader, which
# runs after the answer is sent, looks for it.
@router.post("/shops/{shop_id}/invoices", response_model=InvoiceResponse, status_code=201)
async def upload_invoice(
    shop_id: int,
    background: BackgroundTasks,
    file: UploadFile = File(),
    user: AuthenticatedUser = Depends(get_current_user),
    scopes: ScopeFactory = InjectedScopes(),
) -> InvoiceResponse:
    data = await read_upload(file)
    async with scopes.open() as scope:
        invoice = await scope.resolve(IInvoiceService).upload(user.id, shop_id, data)
    background.add_task(container.resolve(IInvoiceReader).read, invoice.id)
    return InvoiceResponse.from_dto(invoice)


@router.post("/invoices/{invoice_id}/read-again", response_model=InvoiceResponse)
async def read_again(
    invoice_id: int,
    background: BackgroundTasks,
    user: AuthenticatedUser = Depends(get_current_user),
    scopes: ScopeFactory = InjectedScopes(),
) -> InvoiceResponse:
    async with scopes.open() as scope:
        invoice = await scope.resolve(IInvoiceService).read_again(user.id, invoice_id)
    background.add_task(container.resolve(IInvoiceReader).read, invoice.id)
    return InvoiceResponse.from_dto(invoice)


@router.get("/shops/{shop_id}/invoices", response_model=Page[InvoiceResponse])
async def list_invoices(
    shop_id: int,
    month: Month | None = None,
    status: InvoiceStatus | None = None,
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=50, ge=1, le=200),
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> Page[InvoiceResponse]:
    found = await invoices.list_invoices(
        user.id, shop_id, month=month, status=status, page=page, page_size=page_size
    )
    items = [InvoiceResponse.from_dto(dto) for dto in found.items]
    return Page(items=items, total=found.total, page=page, page_size=page_size)


@router.get("/invoices/{invoice_id}", response_model=InvoiceResponse)
async def get_invoice(
    invoice_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> InvoiceResponse:
    return InvoiceResponse.from_dto(await invoices.get(user.id, invoice_id))


@router.patch("/invoices/{invoice_id}", response_model=InvoiceResponse)
async def edit_invoice(
    invoice_id: int,
    body: EditInvoiceRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> InvoiceResponse:
    edited = await invoices.edit(
        user.id, invoice_id, body.changes(), body.confirm, body.not_duplicate_of
    )
    return InvoiceResponse.from_dto(edited)


@router.post("/invoices/{invoice_id}/approve", response_model=InvoiceResponse)
async def approve_invoice(
    invoice_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> InvoiceResponse:
    return InvoiceResponse.from_dto(await invoices.approve(user.id, invoice_id))


@router.post("/invoices/{invoice_id}/reopen", response_model=InvoiceResponse)
async def reopen_invoice(
    invoice_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> InvoiceResponse:
    return InvoiceResponse.from_dto(await invoices.reopen(user.id, invoice_id))


@router.delete("/invoices/{invoice_id}", status_code=204)
async def delete_invoice(
    invoice_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> None:
    await invoices.delete(user.id, invoice_id)


@router.get("/invoices/{invoice_id}/photo", response_class=Response)
async def get_photo(
    invoice_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> Response:
    data, media_type = await invoices.photo(user.id, invoice_id)
    headers = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
    return Response(data, media_type=media_type, headers=headers)


@router.delete("/invoices/{invoice_id}/photo", response_model=InvoiceResponse)
async def delete_photo(
    invoice_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    invoices: IInvoiceService = Injected(IInvoiceService),
) -> InvoiceResponse:
    return InvoiceResponse.from_dto(await invoices.delete_photo(user.id, invoice_id))
