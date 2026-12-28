from __future__ import annotations

import io
import json

from PIL import Image

from app.application.dtos.vision_dto import ImageDTO, VisionReplyDTO
from app.application.iservices.llm.ivision_client import IVisionClient

INVOICE = {
    "supplier": "مؤسسة النور للتجارة",
    "invoice_number": "0417",
    "date": "2027-01-14",
    "currency": "USD",
    "lines": [
        {
            "description": "مناديل ورقية",
            "quantity": 12,
            "unit_price": 1.5,
            "discount": 0,
            "line_total": 18,
        },
        {
            "description": "صابون سائل",
            "quantity": 6,
            "unit_price": 2.75,
            "discount": 0,
            "line_total": 16.5,
        },
    ],
    "subtotal": 34.5,
    "tax": 3.8,
    "shipping": 0,
    "rounding": 0,
    "total": 38.3,
    "total_lbp": 3427850,
}


def invoice(**changes: object) -> dict:
    return json.loads(json.dumps({**INVOICE, **changes}))


def picture(kind: str = "PNG", size: tuple[int, int] = (60, 40), **options: object) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, "white").save(out, kind, **options)
    return out.getvalue()


class FakeVisionClient(IVisionClient):
    """Answers the first and the checking prompt from a script. An exception is raised."""

    def __init__(self, first: object, check: object | None = None, name: str = "fake") -> None:
        self.name = name
        self._first, self._check = first, first if check is None else check
        self.images: list[ImageDTO] = []

    async def ask(self, prompt: str, image: ImageDTO) -> VisionReplyDTO:
        self.images.append(image)
        reply = self._check if prompt.startswith("You are double-checking") else self._first
        if isinstance(reply, Exception):
            raise reply
        text = reply if isinstance(reply, str) else json.dumps(reply, ensure_ascii=False)
        return VisionReplyDTO(text=text, model=self.name, seconds=1.0, total_tokens=100)

    async def aclose(self) -> None: ...
