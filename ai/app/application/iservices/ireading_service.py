from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.invoice_dto import ReadingDTO


class IReadingService(ABC):
    @abstractmethod
    async def read(self, data: bytes, seconds: float | None = None) -> ReadingDTO:
        """`seconds`: how long the caller waits. All the models share it."""
