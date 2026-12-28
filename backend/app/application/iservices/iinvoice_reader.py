from __future__ import annotations

from abc import ABC, abstractmethod


class IInvoiceReader(ABC):
    @abstractmethod
    async def read(self, invoice_id: int) -> None: ...

    @abstractmethod
    async def fail_interrupted(self) -> int: ...
