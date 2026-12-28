from __future__ import annotations

import logging

from app.application.iservices.ireading_service import IReadingService
from app.application.iservices.llm.ivision_client import IVisionClient
from app.application.services.llm.providers import build_vision_client
from app.application.services.llm.resilient_client import ResilientVisionClient
from app.application.services.reading_service import ReadingService
from app.core.config import Settings
from app.core.container import Container
from app.core.prompts import PromptLibrary, load_prompts_or_exit

logger = logging.getLogger(__name__)


def build_models(settings: Settings) -> list[IVisionClient]:
    """The model that reads the invoices, then those that replace it when it cannot."""
    models: list[IVisionClient] = []
    for name in settings.VISION_MODELS.split(","):
        provider, _, model = name.strip().partition(":")
        try:
            models.append(ResilientVisionClient(build_vision_client(settings, provider, model)))
        except ValueError as exc:
            if not models:
                raise
            logger.warning("%s will never read an invoice: %s", name.strip(), exc)
    return models


def configure(container: Container, settings: Settings) -> None:
    container.bind_instance(Settings, settings)
    container.bind_instance(PromptLibrary, load_prompts_or_exit())
    container.bind_instance(list[IVisionClient], build_models(settings))
    container.bind(IReadingService, ReadingService)
