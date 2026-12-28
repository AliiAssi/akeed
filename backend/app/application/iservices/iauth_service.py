from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.user_dto import TokenDTO, UserDTO, UserRole
from app.core.auth import AuthenticatedUser


class IAuthService(ABC):
    @abstractmethod
    async def register(
        self, email: str, password: str, name: str, role: UserRole, shop_name: str | None
    ) -> TokenDTO: ...

    @abstractmethod
    async def login(self, email: str, password: str) -> TokenDTO: ...

    @abstractmethod
    async def google(
        self, id_token: str, role: UserRole | None, shop_name: str | None
    ) -> TokenDTO: ...

    @abstractmethod
    async def authenticate(self, token: str) -> AuthenticatedUser: ...

    @abstractmethod
    async def get_me(self, user_id: int) -> UserDTO: ...
