from __future__ import annotations

from typing import Any

from app.application.dtos.invoice_dto import FlagDTO, InvoiceValuesDTO, ReadingDTO


def parse_reading(body: dict[str, Any]) -> ReadingDTO:
    """The AI service's answer, as our own types."""
    other_values = body.get("other_values", {})
    return ReadingDTO(
        values=InvoiceValuesDTO.model_validate(body["invoice"]),
        flags=[
            FlagDTO(part=part, reasons=reasons, other_values=other_values.get(part, {}))
            for part, reasons in body["flags"].items()
        ],
        model=body["model"],
        raw=body,
    )
