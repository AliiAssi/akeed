from __future__ import annotations

import logging

from app.application.dtos.user_dto import TokenDTO, UserDTO, UserRole
from app.application.iservices.iauth_service import IAuthService
from app.application.iservices.igoogle_verifier import IGoogleVerifier
from app.core.auth import (
    AuthenticatedUser,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.core.config import Settings
from app.core.exceptions import AuthError, ConflictError, SignupNeededError
from app.infrastructure.irepositories.ishop_repository import IShopRepository
from app.infrastructure.irepositories.iuser_repository import IUserRepository

logger = logging.getLogger(__name__)


class AuthService(IAuthService):
    def __init__(
        self,
        users: IUserRepository,
        shops: IShopRepository,
        google: IGoogleVerifier,
        settings: Settings,
    ) -> None:
        self._users = users
        self._shops = shops
        self._google = google
        self._settings = settings

    def _token_for(self, user: UserDTO, *, password_removed: bool = False) -> TokenDTO:
        minutes = self._settings.JWT_EXPIRES_MIN
        token = create_access_token(
            user.id,
            user.role,
            user.token_version,
            secret=self._settings.JWT_SECRET,
            expires_minutes=minutes,
        )
        return TokenDTO(
            access_token=token,
            expires_in=minutes * 60,
            user=user,
            password_removed=password_removed,
        )

    async def register(
        self, email: str, password: str, name: str, role: UserRole, shop_name: str | None
    ) -> TokenDTO:
        password_hash = hash_password(password, self._settings.BCRYPT_ROUNDS)
        user = await self._users.create(
            email.strip().lower(), name, role, password_hash=password_hash
        )
        if user is None:
            raise ConflictError("An account with this email already exists")
        if role == UserRole.SHOP:
            await self._shops.create(user.id, shop_name or name)
        return self._token_for(user)

    async def login(self, email: str, password: str) -> TokenDTO:
        found = await self._users.get_credentials(email.strip().lower())
        if found is None or not verify_password(password, found.password_hash):
            raise AuthError("Invalid email or password")
        return self._token_for(found.user)

    # One button for sign-in and sign-up. A new person first gets SignupNeededError, then sends
    # the same token again with the role.
    async def google(self, id_token: str, role: UserRole | None, shop_name: str | None) -> TokenDTO:
        person = await self._google.verify(id_token)
        user = await self._users.get_by_google(person.sub)
        if user is not None:
            return self._token_for(user)

        found = await self._users.get_credentials(person.email)
        if found is not None:
            if found.google_sub is not None:
                raise ConflictError("This email belongs to another Google account")
            return await self._take_over(found.user, person.sub)

        if role is None:
            raise SignupNeededError(
                "Is this a shop or an accountant?",
                details={"email": person.email, "name": person.name},
            )
        user = await self._users.create(person.email, person.name, role, google_sub=person.sub)
        if user is None:  # a double click: the other request made the account
            raise ConflictError("This account was just created, please sign in again")
        if role == UserRole.SHOP:
            await self._shops.create(user.id, shop_name or person.name)
        return self._token_for(user)

    # Anybody can register an email with a password, only its owner can sign in to it with Google.
    # So whoever had the account before loses it, with the accountants they let in.
    async def _take_over(self, user: UserDTO, google_sub: str) -> TokenDTO:
        moved = await self._users.move_to_google(user.id, google_sub)
        if user.role == UserRole.SHOP:
            await self._shops.remove_all_accountants(user.id)
        logger.info("account %s moved from a password to Google", user.id)
        return self._token_for(moved, password_removed=True)

    async def authenticate(self, token: str) -> AuthenticatedUser:
        claimed = decode_access_token(token, secret=self._settings.JWT_SECRET)
        user = await self._users.get(claimed.id)
        if user is None or user.token_version != claimed.token_version:
            raise AuthError("Please sign in again")
        return claimed

    # A valid token for an account that's since been deleted resolves to 401, not a crash.
    async def get_me(self, user_id: int) -> UserDTO:
        user = await self._users.get(user_id)
        if user is None:
            raise AuthError("Account no longer exists")
        return user
