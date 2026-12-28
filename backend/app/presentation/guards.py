from __future__ import annotations

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.application.iservices.iauth_service import IAuthService
from app.core.auth import AuthenticatedUser
from app.core.container import InjectedScopes, ScopeFactory
from app.core.exceptions import AuthError

_bearer_scheme = HTTPBearer(auto_error=False)


# Its own short scope: some handlers must not hold the database while they run.
async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    scopes: ScopeFactory = InjectedScopes(),
) -> AuthenticatedUser:
    if credentials is None:
        raise AuthError("Not authenticated")
    async with scopes.open() as scope:
        return await scope.resolve(IAuthService).authenticate(credentials.credentials)
