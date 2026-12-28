from __future__ import annotations

from datetime import date

from app.application.dtos.shop_dto import ShopDTO, ShopMonthDTO
from app.application.dtos.user_dto import UserDTO, UserRole
from app.application.iservices.ishop_service import IShopService
from app.core.exceptions import ForbiddenError, NotFoundError
from app.infrastructure.irepositories.ishop_repository import IShopRepository
from app.infrastructure.irepositories.iuser_repository import IUserRepository


class ShopService(IShopService):
    def __init__(self, shops: IShopRepository, users: IUserRepository) -> None:
        self._shops = shops
        self._users = users

    async def list_shops(self, user_id: int, month: date) -> list[ShopMonthDTO]:
        return await self._shops.list_for_user(user_id, month)

    async def list_accountants(self, user_id: int, shop_id: int) -> list[UserDTO]:
        await self._owned(user_id, shop_id)
        return await self._shops.list_accountants(shop_id)

    async def add_accountant(self, user_id: int, shop_id: int, email: str) -> UserDTO:
        await self._owned(user_id, shop_id)
        found = await self._users.get_credentials(email.strip().lower())
        if found is None or found.user.role != UserRole.ACCOUNTANT:
            raise NotFoundError("No accountant uses this email")
        await self._shops.add_accountant(shop_id, found.user.id)
        return found.user

    async def remove_accountant(self, user_id: int, shop_id: int, accountant_id: int) -> None:
        await self._owned(user_id, shop_id)
        if not await self._shops.remove_accountant(shop_id, accountant_id):
            raise NotFoundError("This shop has no such accountant")

    async def _owned(self, user_id: int, shop_id: int) -> ShopDTO:
        shop = await self._shops.get_for_user(shop_id, user_id)
        if shop is None:
            raise NotFoundError("Shop not found")
        if shop.owner_id != user_id:
            raise ForbiddenError("Only the shop can choose its accountants")
        return shop
