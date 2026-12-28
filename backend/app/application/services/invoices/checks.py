from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from app.application.dtos.invoice_dto import (
    FlagDTO,
    FlagReason,
    InvoiceStateDTO,
    InvoiceValuesDTO,
)
from app.core.exceptions import InvalidChangeError

# The same maths as flag_rule.py in ai/. There it judges what the AI read, here it judges the values
# again each time a person changes one.
TOLERANCE = Decimal("0.03")
SINGLE_PARTS = ("supplier", "invoice_number", "date", "currency", "total_lbp")
TOTALS = ("subtotal", "tax", "shipping", "rounding", "total")
LINE_NUMBERS = ("quantity", "unit_price", "discount", "line_total")
REQUIRED = ("supplier", "date", "currency", "total")


def all_parts(values: InvoiceValuesDTO) -> list[str]:
    """Every part that can be yellow, in the order it is read on the page."""
    lines = [f"line {i}" for i in range(1, len(values.lines) + 1)]
    return ["supplier", "invoice_number", "date", "currency", "line list", *lines, "totals",
            "total_lbp"]  # fmt: skip


def adds_up(values: list[Decimal | None], target: Decimal | None) -> bool:
    return None not in values and target is not None and abs(sum(values) - target) <= TOLERANCE


def lira_fits(values: InvoiceValuesDTO) -> bool:
    """A lira total beside dollars is thousands of times bigger, or a separator was misread."""
    if values.currency not in ("USD", "EUR", "GBP") or not values.total or not values.total_lbp:
        return True
    return abs(values.total_lbp) >= 1000 * abs(values.total)


def check(values: InvoiceValuesDTO) -> dict[str, set[FlagReason]]:
    """What is missing or does not add up."""
    found: dict[str, set[FlagReason]] = defaultdict(set)
    for part in SINGLE_PARTS:
        if getattr(values, part) is None:
            found[part].add("unreadable")
    if not lira_fits(values):
        found["total_lbp"].add("maths")

    totals = [getattr(values, key) for key in TOTALS]
    if None in totals:
        found["totals"].add("unreadable")
    elif not adds_up(totals[:-1], values.total):
        found["totals"].add("maths")

    line_totals = [line.line_total for line in values.lines]
    if not values.lines or not adds_up(line_totals, values.subtotal):
        found["line list"].add("maths")
    for i, line in enumerate(values.lines, 1):
        if None in (line.quantity, line.unit_price, line.discount, line.line_total):
            found[f"line {i}"].add("unreadable")
        elif not adds_up([line.quantity * line.unit_price, -line.discount], line.line_total):
            found[f"line {i}"].add("maths")
    return found


def changed_values(old: InvoiceValuesDTO, new: InvoiceValuesDTO) -> dict[str, set[str]]:
    """What a person changed, by part: {"line 2": {"quantity"}}."""

    def changed(keys: tuple[str, ...], x: object, y: object) -> set[str]:
        return {key for key in keys if getattr(x, key) != getattr(y, key)}

    found = {part: changed((part,), old, new) for part in SINGLE_PARTS}
    found["totals"] = changed(TOTALS, old, new)
    if len(old.lines) == len(new.lines):
        for i, (x, y) in enumerate(zip(old.lines, new.lines, strict=True), 1):
            found[f"line {i}"] = changed(LINE_NUMBERS, x, y)
    else:
        # The rows moved, so nothing known about "line 2" still applies.
        found["line list"] = {"lines"}
        found |= {f"line {i}": set(LINE_NUMBERS) for i in range(1, len(old.lines) + 1)}
    return {part: keys for part, keys in found.items() if keys}


def still_in_doubt(flag: FlagDTO | None, changed: set[str]) -> dict[str, float | str] | None:
    """What the second read saw and nobody has answered yet, or None if nothing is open."""
    if flag is None or "reads_differ" not in flag.reasons:
        return None
    left = {key: value for key, value in flag.other_values.items() if key not in changed}
    return left if left or not changed else None


def apply_edit(
    state: InvoiceStateDTO, values: InvoiceValuesDTO, confirm: set[str]
) -> InvoiceStateDTO:
    """The invoice after a person changed values or said "this is right" about some parts.

    Typing a value answers the question about it. It is still checked: if the new numbers do not
    add up, the part is yellow until the numbers fit or the person confirms the page says so.
    """
    parts = all_parts(values)
    unknown = sorted(confirm - set(parts))
    if unknown:
        raise InvalidChangeError("This invoice has no such part", details=unknown)

    changed = changed_values(state.values, values)
    confirmed = (set(state.confirmed) - set(changed)) | confirm
    before = {flag.part: flag for flag in state.flags}
    problems = check(values)

    flags = []
    for part in parts:
        if part in confirmed:
            continue
        reasons = set(problems.get(part, ()))
        other_values = still_in_doubt(before.get(part), changed.get(part, set()))
        if other_values is not None:
            reasons.add("reads_differ")
        if reasons:
            flags.append(
                FlagDTO(part=part, reasons=sorted(reasons), other_values=other_values or {})
            )
    return InvoiceStateDTO(
        values=values, flags=flags, confirmed=[part for part in parts if part in confirmed]
    )


def missing_values(values: InvoiceValuesDTO) -> list[str]:
    """What an accounting entry cannot do without."""
    return [key for key in REQUIRED if getattr(values, key) is None]
