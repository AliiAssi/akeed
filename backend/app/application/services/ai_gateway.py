from __future__ import annotations

import asyncio
import logging

import httpx
from pydantic import ValidationError

from app.application.dtos.invoice_dto import ReadingDTO
from app.application.iservices.iai_gateway import IAIGateway
from app.application.services.invoices.reading import parse_reading
from app.core.config import Settings
from app.core.exceptions import ReadingFailedError

logger = logging.getLogger(__name__)

# The AI service's own error codes that are worth telling the person about.
_KNOWN = {"bad_file", "daily_limit", "unusable_reply", "vision_unavailable"}


class AIGateway(IAIGateway):
    def __init__(self, settings: Settings, client: httpx.AsyncClient | None = None) -> None:
        self._url = f"{settings.AI_SERVICE_URL.rstrip('/')}/invoices/read"
        self._key = settings.INTERNAL_API_KEY
        self._seconds = settings.AI_TIMEOUT_SECONDS
        self._turn = asyncio.Semaphore(settings.AI_READS_AT_ONCE)
        self._client = client or httpx.AsyncClient(
            timeout=httpx.Timeout(settings.AI_TIMEOUT_SECONDS, connect=10.0)
        )

    async def read_invoice(self, data: bytes, seconds: float | None = None) -> ReadingDTO:
        try:
            async with self._turn:
                response = await self._client.post(
                    self._url,
                    params={"seconds": seconds or self._seconds},
                    headers={"X-Internal-Key": self._key},
                    files={"file": ("invoice", data)},
                )
        except httpx.HTTPError as exc:
            logger.warning("AI service unreachable (%s)", type(exc).__name__)
            raise ReadingFailedError("ai_unavailable") from exc

        try:
            body = response.json()
            if response.is_error:
                code = body["error"]["code"]
                raise ReadingFailedError(code if code in _KNOWN else "ai_unavailable")
            return parse_reading(body)
        except (ValueError, KeyError, TypeError, AttributeError, ValidationError) as exc:
            logger.warning("AI service sent something unexpected (HTTP %s)", response.status_code)
            raise ReadingFailedError("ai_unavailable") from exc

    async def aclose(self) -> None:
        await self._client.aclose()
