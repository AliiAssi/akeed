from __future__ import annotations

from fastapi import APIRouter, Depends

from app.application.iservices.iauth_service import IAuthService
from app.core.auth import AuthenticatedUser
from app.core.config import Settings
from app.core.container import Injected, container
from app.presentation.guards import get_current_user
from app.presentation.schemas.auth_schemas import (
    AuthConfigResponse,
    GoogleRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)

router = APIRouter(tags=["auth"])


@router.post("/auth/register", response_model=TokenResponse, status_code=201)
async def register(
    body: RegisterRequest, auth: IAuthService = Injected(IAuthService)
) -> TokenResponse:
    token = await auth.register(body.email, body.password, body.name, body.role, body.shop_name)
    return TokenResponse.from_dto(token)


@router.post("/auth/login", response_model=TokenResponse)
async def login(body: LoginRequest, auth: IAuthService = Injected(IAuthService)) -> TokenResponse:
    return TokenResponse.from_dto(await auth.login(body.email, body.password))


@router.post("/auth/google", response_model=TokenResponse)
async def google(body: GoogleRequest, auth: IAuthService = Injected(IAuthService)) -> TokenResponse:
    return TokenResponse.from_dto(await auth.google(body.id_token, body.role, body.shop_name))


@router.get("/auth/config", response_model=AuthConfigResponse)
async def auth_config() -> AuthConfigResponse:
    client_id = container.resolve(Settings).GOOGLE_CLIENT_ID
    return AuthConfigResponse(google_client_id=client_id or None)


@router.get("/me", response_model=UserResponse)
async def me(
    user: AuthenticatedUser = Depends(get_current_user),
    auth: IAuthService = Injected(IAuthService),
) -> UserResponse:
    return UserResponse.from_dto(await auth.get_me(user.id))
