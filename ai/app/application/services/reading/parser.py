from __future__ import annotations

import json
import math
import re
from datetime import date
from typing import Any

from app.application.dtos.invoice_dto import InvoiceDTO, LineDTO

LINE_NUMBERS = ("quantity", "unit_price", "discount", "line_total")
TOTALS = ("subtotal", "tax", "shipping", "rounding", "total")
DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

# Signs that can mean two currencies are left out on purpose (DH, £, ريال...): Akeed then asks.
_CURRENCY_SIGNS = {
    "$": "USD", "US$": "USD", "دولار": "USD", "دولارأمريكي": "USD", "€": "EUR", "يورو": "EUR",
    "LL": "LBP", "لل": "LBP", "ليرةلبنانية": "LBP", "لس": "SYP",
    "دإ": "AED", "رس": "SAR", "جم": "EGP", "LE": "EGP", "دم": "MAD", "دت": "TND", "دج": "DZD",
    "دك": "KWD", "دأ": "JOD", "رق": "QAR", "رع": "OMR", "دب": "BHD", "دع": "IQD", "₺": "TRY",
    "لد": "LYD",
}  # fmt: skip
_CURRENCY_CODES = {*_CURRENCY_SIGNS.values(), "GBP", "CHF", "CNY", "JPY", "CAD", "AUD", "SEK"}


def parse_reply(text: str) -> InvoiceDTO | None:
    """The model's reply as an invoice, or None if it is not usable."""
    # ١٢٣ outside quotes is not valid JSON, so the digits are changed before loading
    found = re.search(r"\{.*\}", text.translate(DIGITS), re.DOTALL)
    try:
        raw = json.loads(found.group(0)) if found else None
    except json.JSONDecodeError:
        return None
    return parse_invoice(raw)


def parse_invoice(raw: Any) -> InvoiceDTO | None:
    if not isinstance(raw, dict) or not isinstance(raw.get("lines"), list):
        return None
    return InvoiceDTO(
        supplier=to_text(raw.get("supplier")),
        invoice_number=to_text(raw.get("invoice_number")),
        date=to_date(raw.get("date")),
        currency=to_currency(raw.get("currency")),
        lines=[
            LineDTO(
                description=to_text(line.get("description")),
                **{key: to_number(line.get(key)) for key in LINE_NUMBERS},
            )
            for line in raw["lines"]
            if isinstance(line, dict)
        ],
        total_lbp=to_number(raw.get("total_lbp")),
        **{key: to_number(raw.get(key)) for key in TOTALS},
    )


def to_number(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int | float):
        return float(value) if math.isfinite(value) else None
    text = str(value).translate(DIGITS).replace("٫", ".")
    text = re.sub(r"(?:[^\W\d_]\.?)+", "", text)  # ل.ل. or د.إ, together with their dots
    text = re.sub(r"[^\d.,\-]", "", text)
    # 1.234,50 or 20 288,90: here the comma is the decimal point
    comma = re.fullmatch(r"(.*),(\d{1,2})", text)
    if comma:
        text = f"{comma[1].replace('.', '')}.{comma[2]}"
    try:
        return float(text.replace(",", ""))
    except ValueError:
        return None


def to_text(value: Any) -> str | None:
    if value is None or isinstance(value, dict | list | bool):
        return None
    return " ".join(str(value).translate(DIGITS).split()) or None


def to_date(value: Any) -> str | None:
    try:
        return date.fromisoformat(str(value or "").translate(DIGITS).strip()).isoformat()
    except ValueError:
        return None


def to_currency(value: Any) -> str | None:
    # without spaces, dots, and the invisible marks that set the writing direction
    text = re.sub(r"[\s.\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", str(value or "")).upper()
    code = _CURRENCY_SIGNS.get(text, text)
    return code if code in _CURRENCY_CODES else None


def plain(text: str | None) -> str:
    """Text without the differences that do not matter: vowel marks, أ/ا, ة/ه, spaces, dots."""
    text = re.sub(r"[\u064b-\u0652\u0640]", "", (text or "").lower())
    text = re.sub("[أإآ]", "ا", text).replace("ة", "ه").replace("ى", "ي")
    return re.sub(r"[^\w]", "", text)


def plain_number(text: str | None) -> str:
    """Only the digits: INV-٣٨٥٦٤ and 38564-INV are the same invoice number."""
    return re.sub(r"\D", "", (text or "").translate(DIGITS)) or plain(text)
