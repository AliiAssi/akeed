from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.user_dto import UserCredentialsDTO, UserDTO, UserRole


class IUserRepository(ABC):
    @abstractmethod
    async def get(self, user_id: int) -> UserDTO | None: ...

    @abstractmethod
    async def get_credentials(self, email: str) -> UserCredentialsDTO | None: ...

    @abstractmethod
    async def get_by_google(self, google_sub: str) -> UserDTO | None: ...

    @abstractmethod
    async def create(
        self,
        email: str,
        name: str,
        role: UserRole,
        *,
        password_hash: str | None = None,
        google_sub: str | None = None,
    ) -> UserDTO | None:
        """None if the account exists already."""

    @abstractmethod
    async def move_to_google(self, user_id: int, google_sub: str) -> UserDTO:
        """From now on only Google opens this account: no password, and no older sign-in."""
