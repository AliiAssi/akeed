from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import date


class IExportService(ABC):
    @abstractmethod
    async def export_month(self, user_id: int, shop_id: int, month: date) -> tuple[str, bytes]: ...
