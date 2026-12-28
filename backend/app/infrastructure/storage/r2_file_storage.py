from __future__ import annotations

import asyncio
import uuid
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.core.config import Settings
from app.infrastructure.storage.ifile_storage import IFileStorage


def r2_client(settings: Settings) -> Any:
    return boto3.client(
        "s3",
        endpoint_url=f"https://{settings.R2_ACCOUNT_ID}.r2.cloudflarestorage.com",
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        region_name="auto",
        config=Config(
            connect_timeout=5,
            read_timeout=20,
            retries={"mode": "standard", "total_max_attempts": 3},
            # R2 does not know the checksums that boto3 adds by default
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )


class R2FileStorage(IFileStorage):
    """Photos in a private Cloudflare R2 bucket. Never public: the app sends them itself."""

    def __init__(self, settings: Settings) -> None:
        self._bucket = settings.R2_BUCKET
        self._client = r2_client(settings)

    async def save(self, data: bytes) -> str:
        key = uuid.uuid4().hex
        await asyncio.to_thread(
            self._client.put_object, Bucket=self._bucket, Key=f"uploads/{key}", Body=data
        )
        return key

    async def read(self, key: str) -> bytes | None:
        def download() -> bytes:
            found = self._client.get_object(Bucket=self._bucket, Key=f"uploads/{key}")
            return found["Body"].read()

        try:
            return await asyncio.to_thread(download)
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "NoSuchKey":
                return None
            raise

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(
            self._client.delete_object, Bucket=self._bucket, Key=f"uploads/{key}"
        )
