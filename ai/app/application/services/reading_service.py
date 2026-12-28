from __future__ import annotations

import asyncio
import logging
import time

from app.application.dtos.invoice_dto import ReadingDTO
from app.application.dtos.vision_dto import ImageDTO
from app.application.iservices.ireading_service import IReadingService
from app.application.iservices.llm.ivision_client import IVisionClient
from app.application.services.reading.flag_rule import find_flags, find_other_values
from app.application.services.reading.image import prepare_image
from app.application.services.reading.parser import parse_reply
from app.core.config import Settings
from app.core.exceptions import (
    AppError,
    DailyLimitError,
    UnusableReplyError,
    VisionUnavailableError,
)
from app.core.prompts import PromptLibrary

logger = logging.getLogger(__name__)


class ReadingService(IReadingService):
    def __init__(
        self, models: list[IVisionClient], prompts: PromptLibrary, settings: Settings
    ) -> None:
        self._models = models
        self._prompts = prompts
        self._seconds = settings.VISION_SECONDS_PER_MODEL

    async def read(self, data: bytes, seconds: float | None = None) -> ReadingDTO:
        started = time.monotonic()
        image = await asyncio.to_thread(prepare_image, data)
        problems: list[AppError] = []
        for model in self._models:
            each = self._seconds
            if seconds is not None:  # a little less, so that our answer still arrives in time
                left = started + 0.95 * seconds - time.monotonic()
                # Half for this one: the first model is the best and the slowest
                each = min(each, left if model is self._models[-1] else left / 2)
            try:
                return await self._read_with(model, image, each)
            except (VisionUnavailableError, UnusableReplyError) as exc:
                logger.warning("%s could not read an invoice: %s", model.name, exc)
                problems.append(exc)
        # "Come back tomorrow" is only true if no model can be tried again sooner
        raise next((p for p in problems if not isinstance(p, DailyLimitError)), problems[0])

    # Both reads by the same model: comparing two different models was never measured.
    async def _read_with(self, model: IVisionClient, image: ImageDTO, seconds: float) -> ReadingDTO:
        prompts = (self._prompts.first_read(), self._prompts.check_read())
        asks = [asyncio.create_task(model.ask(prompt, image)) for prompt in prompts]
        try:
            async with asyncio.timeout(seconds):
                first, check = await asyncio.gather(*asks)
        except TimeoutError as exc:
            raise VisionUnavailableError(f"no answer in {seconds:.0f}s") from exc
        finally:
            for ask in asks:  # when one fails, the other must not go on using the quota
                ask.cancel()

        a, b = parse_reply(first.text), parse_reply(check.text)
        if a is None or b is None:
            raise UnusableReplyError(
                f"The model's reply could not be used (finish: {first.finish}, {check.finish})"
            )

        reading = ReadingDTO(
            invoice=a,
            flags=find_flags(a, b),
            other_values=find_other_values(a, b),
            model=first.model,
            seconds=max(first.seconds, check.seconds),
            tokens=first.total_tokens + check.total_tokens,
        )
        logger.info(
            "read an invoice: %d lines, %d flags, %.1fs, %d tokens (%s)",
            len(a.lines),
            len(reading.flags),
            reading.seconds,
            reading.tokens,
            reading.model,
        )
        return reading
