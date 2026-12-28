from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.user_dto import GoogleIdentityDTO


class IGoogleVerifier(ABC):
    @abstractmethod
    async def verify(self, id_token: str) -> GoogleIdentityDTO:
        """Who this token belongs to. Raises AuthError if Google did not make it for us."""
