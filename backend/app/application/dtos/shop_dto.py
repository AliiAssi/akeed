from __future__ import annotations

from pydantic import BaseModel


class ShopDTO(BaseModel):
    id: int
    name: str
    owner_id: int


class ShopMonthDTO(BaseModel):
    """A shop with its month, as on the accountant's first screen."""

    id: int
    name: str
    received: int = 0
    approved: int = 0

    @property
    def to_check(self) -> int:
        return self.received - self.approved
