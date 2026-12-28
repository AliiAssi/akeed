from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Header, Response, UploadFile

from app.application.dtos.guest_dto import GuestDTO
from app.application.iservices.iguest_service import IGuestService
from app.core.auth import create_guest_token, decode_guest_token
from app.core.config import Settings
from app.core.container import container
from app.presentation.guests import get_guest, get_ip
from app.presentation.schemas.guest_schemas import GuestReadingResponse, GuestResponse
from app.presentation.uploads import read_upload

router = APIRouter(prefix="/guest", tags=["guest"])


# Trying the tool without an account. The service opens its own short database sessions, because
# the guest waits here while the AI reads.
@router.get("", response_model=GuestResponse)
async def start(
    x_guest_token: str | None = Header(default=None), ip: str = Depends(get_ip)
) -> GuestResponse:
    secret = container.resolve(Settings).JWT_SECRET
    browser = decode_guest_token(x_guest_token or "", secret=secret) or uuid.uuid4().hex
    status = await container.resolve(IGuestService).status(GuestDTO(browser=browser, ip=ip))
    return GuestResponse(
        guest_token=create_guest_token(browser, secret=secret),
        **status.model_dump(),
    )


@router.get("/samples/{number}/photo", response_class=Response)
async def get_sample_photo(number: int) -> Response:
    headers = {"Cache-Control": "public, max-age=86400"}
    photo = container.resolve(IGuestService).sample_photo(number)
    return Response(photo, media_type="image/png", headers=headers)


@router.post("/samples/{number}/read", response_model=GuestReadingResponse)
async def read_sample(number: int, guest: GuestDTO = Depends(get_guest)) -> GuestReadingResponse:
    reading = await container.resolve(IGuestService).read_sample(guest, number)
    return GuestReadingResponse.from_dto(reading)


@router.post("/read", response_model=GuestReadingResponse)
async def read_photo(
    file: UploadFile = File(), guest: GuestDTO = Depends(get_guest)
) -> GuestReadingResponse:
    data = await read_upload(file)
    reading = await container.resolve(IGuestService).read_photo(guest, data)
    return GuestReadingResponse.from_dto(reading)
