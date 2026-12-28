from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.application.dtos.invoice_dto import ReadingDTO
from app.application.services.invoices.reading import parse_reading
from app.core.exceptions import NotFoundError

# Invented invoices, made by scripts/make_guest_samples.py. Each has the reading we once got for it.
FOLDER = Path(__file__).resolve().parents[4] / "guest_samples"
NUMBERS = (1, 2, 3)


@lru_cache
def sample_photo(number: int) -> bytes:
    if number not in NUMBERS:
        raise NotFoundError("There is no such sample")
    return (FOLDER / f"{number}.png").read_bytes()


@lru_cache
def saved_reading(number: int) -> ReadingDTO:
    return parse_reading(json.loads((FOLDER / f"{number}.json").read_text(encoding="utf-8")))
