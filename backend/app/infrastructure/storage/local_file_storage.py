from __future__ import annotations

import asyncio
import re
import uuid
from pathlib import Path

from app.core.config import Settings
from app.infrastructure.storage.ifile_storage import IFileStorage


class LocalFileStorage(IFileStorage):
    """Photos on this computer's disk, when no R2 bucket is set."""

    def __init__(self, settings: Settings) -> None:
        self._folder = settings.UPLOAD_DIR

    async def save(self, data: bytes) -> str:
        key = uuid.uuid4().hex

        def write() -> None:
            self._folder.mkdir(parents=True, exist_ok=True)
            self._path(key).write_bytes(data)

        await asyncio.to_thread(write)
        return key

    async def read(self, key: str) -> bytes | None:
        try:
            return await asyncio.to_thread(self._path(key).read_bytes)
        except FileNotFoundError:
            return None

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self._path(key).unlink, missing_ok=True)

    def _path(self, key: str) -> Path:
        if not re.fullmatch(r"[0-9a-f]{32}", key):
            raise ValueError("not a storage key")
        return self._folder / key
