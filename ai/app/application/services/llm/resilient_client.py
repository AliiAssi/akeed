from __future__ import annotations

import asyncio
import logging

from app.application.dtos.vision_dto import ImageDTO, VisionReplyDTO
from app.application.iservices.llm.ivision_client import IVisionClient
from app.core.exceptions import VisionUnavailableError

logger = logging.getLogger(__name__)


class ResilientVisionClient(IVisionClient):
    """Tries again after a passing problem.

    Reading runs in the background, so it can wait out a limit per minute, but not one per day.
    """

    def __init__(
        self,
        inner: IVisionClient,
        *,
        attempts: int = 4,
        first_wait: float = 2,
        max_wait: float = 65,
    ) -> None:
        self.name = inner.name
        self._inner = inner
        self._attempts = attempts
        self._first_wait = first_wait
        self._max_wait = max_wait

    async def ask(self, prompt: str, image: ImageDTO) -> VisionReplyDTO:
        attempt = 0
        while True:
            try:
                return await self._inner.ask(prompt, image)
            except VisionUnavailableError as exc:
                wait = max(exc.retry_after, self._first_wait * 2**attempt)
                attempt += 1
                if not exc.retryable or attempt >= self._attempts or wait > self._max_wait:
                    raise
                logger.info("model call failed (%s); trying again in %.0fs", exc, wait)
                await asyncio.sleep(wait)

    async def aclose(self) -> None:
        await self._inner.aclose()
