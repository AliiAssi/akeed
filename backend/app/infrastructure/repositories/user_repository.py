from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.dtos.user_dto import UserCredentialsDTO, UserDTO, UserRole
from app.infrastructure.irepositories.iuser_repository import IUserRepository
from app.infrastructure.models.user import User


def user_to_dto(user: User) -> UserDTO:
    return UserDTO(
        id=user.id,
        email=user.email,
        name=user.name,
        role=user.role,
        created_at=user.created_at,
        token_version=user.token_version,
    )


class UserRepository(IUserRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, user_id: int) -> UserDTO | None:
        user = await self._session.get(User, user_id)
        return user_to_dto(user) if user else None

    async def get_credentials(self, email: str) -> UserCredentialsDTO | None:
        user = await self._session.scalar(select(User).where(User.email == email))
        if user is None:
            return None
        return UserCredentialsDTO(
            user=user_to_dto(user), password_hash=user.password_hash, google_sub=user.google_sub
        )

    async def get_by_google(self, google_sub: str) -> UserDTO | None:
        user = await self._session.scalar(select(User).where(User.google_sub == google_sub))
        return user_to_dto(user) if user else None

    # Also safe when the same person registers twice at the same moment.
    async def create(
        self,
        email: str,
        name: str,
        role: UserRole,
        *,
        password_hash: str | None = None,
        google_sub: str | None = None,
    ) -> UserDTO | None:
        user = await self._session.scalar(
            insert(User)
            .values(
                email=email,
                name=name,
                role=role,
                password_hash=password_hash,
                google_sub=google_sub,
            )
            .on_conflict_do_nothing()
            .returning(User)
        )
        return user_to_dto(user) if user else None

    async def move_to_google(self, user_id: int, google_sub: str) -> UserDTO:
        user = await self._session.scalar(
            update(User)
            .where(User.id == user_id)
            .values(google_sub=google_sub, password_hash=None, token_version=User.token_version + 1)
            .returning(User)
            .execution_options(populate_existing=True)
        )
        assert user is not None
        return user_to_dto(user)
