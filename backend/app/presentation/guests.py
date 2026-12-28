from __future__ import annotations

import hmac
from ipaddress import IPv6Address, ip_address, ip_network

from fastapi import Depends, Header, Request

from app.application.dtos.guest_dto import GuestDTO
from app.core.auth import decode_guest_token
from app.core.config import Settings
from app.core.container import container
from app.core.exceptions import AuthError


# The visitor talks to the frontend, and the frontend's server to us. So it must pass the visitor's
# address on, and prove with the internal key that it is the frontend: anybody can type a header.
# Without that, all its visitors share one address and one limit.
def get_ip(
    request: Request,
    x_client_ip: str | None = Header(default=None),
    x_internal_key: str | None = Header(default=None),
) -> str:
    key = container.resolve(Settings).INTERNAL_API_KEY
    is_frontend = hmac.compare_digest((x_internal_key or "").encode(), key.encode())
    if is_frontend and x_client_ip:
        return normal_ip(x_client_ip)
    return normal_ip(request.client.host if request.client else "")


def normal_ip(text: str) -> str:
    """One name per connection. A home with IPv6 owns a whole /64, so that counts as one."""
    try:
        address = ip_address(text.strip())
    except ValueError:
        return "unknown"
    if isinstance(address, IPv6Address):
        if address.ipv4_mapped is None:
            return str(ip_network((address, 64), strict=False))
        address = address.ipv4_mapped
    return str(address)


def get_guest(
    x_guest_token: str | None = Header(default=None), ip: str = Depends(get_ip)
) -> GuestDTO:
    secret = container.resolve(Settings).JWT_SECRET
    browser = decode_guest_token(x_guest_token or "", secret=secret)
    if browser is None:
        raise AuthError("Ask GET /guest for a guest token first")
    return GuestDTO(browser=browser, ip=ip)
