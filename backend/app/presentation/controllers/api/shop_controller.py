from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, Depends, Response

from app.application.iservices.iexport_service import IExportService
from app.application.iservices.ishop_service import IShopService
from app.core.auth import AuthenticatedUser
from app.core.container import Injected
from app.presentation.guards import get_current_user
from app.presentation.schemas.auth_schemas import UserResponse
from app.presentation.schemas.common import Month
from app.presentation.schemas.shop_schemas import AddAccountantRequest, ShopResponse

router = APIRouter(prefix="/shops", tags=["shops"])

_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("", response_model=list[ShopResponse])
async def list_shops(
    month: Month,
    user: AuthenticatedUser = Depends(get_current_user),
    shops: IShopService = Injected(IShopService),
) -> list[ShopResponse]:
    return [ShopResponse.from_dto(dto) for dto in await shops.list_shops(user.id, month)]


@router.get("/{shop_id}/accountants", response_model=list[UserResponse])
async def list_accountants(
    shop_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    shops: IShopService = Injected(IShopService),
) -> list[UserResponse]:
    return [UserResponse.from_dto(dto) for dto in await shops.list_accountants(user.id, shop_id)]


@router.post("/{shop_id}/accountants", response_model=UserResponse, status_code=201)
async def add_accountant(
    shop_id: int,
    body: AddAccountantRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    shops: IShopService = Injected(IShopService),
) -> UserResponse:
    return UserResponse.from_dto(await shops.add_accountant(user.id, shop_id, body.email))


@router.delete("/{shop_id}/accountants/{accountant_id}", status_code=204)
async def remove_accountant(
    shop_id: int,
    accountant_id: int,
    user: AuthenticatedUser = Depends(get_current_user),
    shops: IShopService = Injected(IShopService),
) -> None:
    await shops.remove_accountant(user.id, shop_id, accountant_id)


@router.get("/{shop_id}/export", response_class=Response)
async def export_month(
    shop_id: int,
    month: Month,
    user: AuthenticatedUser = Depends(get_current_user),
    exports: IExportService = Injected(IExportService),
) -> Response:
    name, workbook = await exports.export_month(user.id, shop_id, month)
    disposition = f"attachment; filename=\"akeed.xlsx\"; filename*=UTF-8''{quote(name, safe='')}"
    return Response(workbook, media_type=_XLSX, headers={"Content-Disposition": disposition})
