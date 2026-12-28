from __future__ import annotations

from abc import ABC, abstractmethod

from app.application.dtos.vision_dto import ImageDTO, VisionReplyDTO


class IVisionClient(ABC):
    name: str  # "gemini:gemini-3.8-flash"

    @abstractmethod
    async def ask(self, prompt: str, image: ImageDTO) -> VisionReplyDTO: ...

    @abstractmethod
    async def aclose(self) -> None: ...
