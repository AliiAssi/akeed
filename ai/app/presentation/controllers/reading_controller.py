from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, UploadFile

from app.application.dtos.invoice_dto import ReadingDTO
from app.application.iservices.ireading_service import IReadingService
from app.core.auth import require_internal_key
from app.core.config import Settings
from app.core.container import container
from app.core.exceptions import BadFileError

router = APIRouter(dependencies=[Depends(require_internal_key)])


@router.post("/invoices/read", response_model=ReadingDTO)
async def read_invoice(
    file: UploadFile = File(), seconds: float | None = Query(default=None, gt=0)
) -> ReadingDTO:
    limit = container.resolve(Settings).MAX_UPLOAD_MB
    data = await file.read(limit * 1024 * 1024 + 1)
    if len(data) > limit * 1024 * 1024:
        raise BadFileError(f"The file is larger than {limit} MB")
    return await container.resolve(IReadingService).read(data, seconds)
