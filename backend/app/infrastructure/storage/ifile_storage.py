from __future__ import annotations

from abc import ABC, abstractmethod


class IFileStorage(ABC):
    @abstractmethod
    async def save(self, data: bytes) -> str:
        """Keeps the file and returns the key to find it again."""

    @abstractmethod
    async def read(self, key: str) -> bytes | None: ...

    @abstractmethod
    async def delete(self, key: str) -> None: ...
