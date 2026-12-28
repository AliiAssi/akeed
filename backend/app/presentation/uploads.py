from __future__ import annotations

from fastapi import UploadFile

from app.core.config import Settings
from app.core.container import container
from app.core.exceptions import BadFileError


async def read_upload(file: UploadFile) -> bytes:
    limit = container.resolve(Settings).MAX_UPLOAD_MB
    data = await file.read(limit * 1024 * 1024 + 1)
    if len(data) > limit * 1024 * 1024:
        raise BadFileError(f"The file is larger than {limit} MB")
    return data
