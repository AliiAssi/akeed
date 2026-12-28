from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date

from app.application.dtos.shop_dto import ShopMonthDTO
from app.application.dtos.user_dto import UserDTO


class IShopService(ABC):
    @abstractmethod
    async def list_shops(self, user_id: int, month: date) -> list[ShopMonthDTO]: ...

    @abstractmethod
    async def list_accountants(self, user_id: int, shop_id: int) -> list[UserDTO]: ...

    @abstractmethod
    async def add_accountant(self, user_id: int, shop_id: int, email: str) -> UserDTO: ...

    @abstractmethod
    async def remove_accountant(self, user_id: int, shop_id: int, accountant_id: int) -> None: ...
