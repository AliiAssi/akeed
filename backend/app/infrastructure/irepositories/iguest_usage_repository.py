from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Collection
from datetime import date


class IGuestUsageRepository(ABC):
    @abstractmethod
    async def add(self, day: date, who: str) -> int:
        """Count one more read, and say how many that makes. Others wait until it is committed."""

    @abstractmethod
    async def give_back(self, day: date, who: str) -> None: ...

    @abstractmethod
    async def counts(self, day: date, whos: Collection[str]) -> dict[str, int]: ...

    @abstractmethod
    async def forget_before(self, day: date) -> None: ...
