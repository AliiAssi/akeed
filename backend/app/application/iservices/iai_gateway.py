from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.invoice_dto import ReadingDTO


class IAIGateway(ABC):
    @abstractmethod
    async def read_invoice(self, data: bytes, seconds: float | None = None) -> ReadingDTO:
        """`seconds`: how long to wait for the answer, if not as long as usual."""

    @abstractmethod
    async def aclose(self) -> None: ...
