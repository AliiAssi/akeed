from __future__ import annotations

from collections import defaultdict

from app.application.dtos.invoice_dto import FlagReason, InvoiceDTO
from app.application.services.reading.parser import LINE_NUMBERS, TOTALS, plain, plain_number

TOLERANCE = 0.03

_COMPARE = {"supplier": plain, "invoice_number": plain_number}
SINGLE_PARTS = ("supplier", "invoice_number", "date", "currency", "total_lbp")


def same(part: str, a: object, b: object) -> bool:
    """Is it the same value? Something unreadable is never the same as anything."""
    if a is None or b is None:
        return False
    if isinstance(a, float) and isinstance(b, float):
        return abs(a - b) < 0.005
    clean = _COMPARE.get(part)
    return clean(a) == clean(b) if clean else a == b


def adds_up(values: list[float | None], target: float | None) -> bool:
    return None not in values and target is not None and abs(sum(values) - target) <= TOLERANCE


def lira_fits(invoice: InvoiceDTO) -> bool:
    """A lira total beside dollars is thousands of times bigger. If it is not, both reads may have
    taken a thousands mark for a decimal point: ١٤٬٩٠١٬٧٥٠ became 14901.75."""
    if invoice.currency not in ("USD", "EUR", "GBP") or not invoice.total or not invoice.total_lbp:
        return True
    return abs(invoice.total_lbp) >= 1000 * abs(invoice.total)


def find_flags(a: InvoiceDTO, b: InvoiceDTO) -> dict[str, list[FlagReason]]:
    """What Akeed asks about. `a` is the answer and `b` only a check of it.

    Item names are not compared: small spelling differences would add questions about something
    that is not a number.
    """
    flags: dict[str, set[FlagReason]] = defaultdict(set)

    for part in SINGLE_PARTS:
        if getattr(a, part) is None:
            flags[part].add("unreadable")
        elif not same(part, getattr(a, part), getattr(b, part)):
            flags[part].add("reads_differ")

    if not lira_fits(a):
        flags["total_lbp"].add("maths")

    totals = [getattr(a, key) for key in TOTALS]
    if None in totals:
        flags["totals"].add("unreadable")
    elif not adds_up(totals[:-1], a.total):
        flags["totals"].add("maths")
    if any(not same(key, getattr(a, key), getattr(b, key)) for key in TOTALS):
        flags["totals"].add("reads_differ")

    if len(a.lines) != len(b.lines):
        flags["line list"].add("reads_differ")
    if not a.lines or not adds_up([line.line_total for line in a.lines], a.subtotal):
        flags["line list"].add("maths")

    for i, line in enumerate(a.lines):
        part, other = f"line {i + 1}", b.lines[i] if i < len(b.lines) else None
        if None in (line.quantity, line.unit_price, line.discount, line.line_total):
            flags[part].add("unreadable")
        elif not adds_up([line.quantity * line.unit_price, -line.discount], line.line_total):
            flags[part].add("maths")
        if other is None or any(
            not same(key, getattr(line, key), getattr(other, key)) for key in LINE_NUMBERS
        ):
            flags[part].add("reads_differ")

    return {part: sorted(reasons) for part, reasons in flags.items()}


def find_other_values(a: InvoiceDTO, b: InvoiceDTO) -> dict[str, dict[str, float | str]]:
    """Where the second read saw something else, what it saw."""

    def differing(keys: tuple[str, ...], x: object, y: object) -> dict[str, float | str]:
        pairs = {key: (getattr(x, key), getattr(y, key)) for key in keys}
        return {k: v for k, (u, v) in pairs.items() if v is not None and not same(k, u, v)}

    found = {part: differing((part,), a, b) for part in SINGLE_PARTS}
    found["totals"] = differing(TOTALS, a, b)
    if len(a.lines) == len(b.lines):
        for i, (x, y) in enumerate(zip(a.lines, b.lines, strict=True), 1):
            found[f"line {i}"] = differing(LINE_NUMBERS, x, y)
    return {part: values for part, values in found.items() if values}
