from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date

from app.application.dtos.shop_dto import ShopDTO, ShopMonthDTO
from app.application.dtos.user_dto import UserDTO


class IShopRepository(ABC):
    @abstractmethod
    async def create(self, owner_id: int, name: str) -> ShopDTO: ...

    @abstractmethod
    async def get_for_user(self, shop_id: int, user_id: int) -> ShopDTO | None:
        """The shop, if this user owns it or is its accountant."""

    @abstractmethod
    async def lock(self, shop_id: int) -> None:
        """Until the end of the transaction, others who lock this shop wait."""

    @abstractmethod
    async def list_for_user(self, user_id: int, month: date) -> list[ShopMonthDTO]: ...

    @abstractmethod
    async def list_accountants(self, shop_id: int) -> list[UserDTO]: ...

    @abstractmethod
    async def add_accountant(self, shop_id: int, user_id: int) -> None: ...

    @abstractmethod
    async def remove_accountant(self, shop_id: int, user_id: int) -> bool: ...

    @abstractmethod
    async def remove_all_accountants(self, owner_id: int) -> None: ...
