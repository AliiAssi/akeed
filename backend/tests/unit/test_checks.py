from __future__ import annotations

from datetime import date
from decimal import Decimal as D

import pytest

from app.application.dtos.invoice_dto import FlagDTO, InvoiceStateDTO, InvoiceValuesDTO, LineDTO
from app.application.services.invoices.checks import apply_edit, check, missing_values
from app.core.exceptions import InvalidChangeError


def line(quantity="12", unit_price="1.5", discount="0", line_total="18") -> LineDTO:
    return LineDTO(quantity=quantity, unit_price=unit_price, discount=discount,
                   line_total=line_total)  # fmt: skip


def values(**changes) -> InvoiceValuesDTO:
    base = {
        "supplier": "مؤسسة النور للتجارة",
        "invoice_number": "0417",
        "date": date(2027, 1, 14),
        "currency": "USD",
        "lines": [line(), line("6", "2.75", "0", "16.5")],
        "subtotal": D("34.5"),
        "tax": D("3.8"),
        "shipping": D(0),
        "rounding": D(0),
        "total": D("38.3"),
        "total_lbp": D(0),
    }
    return InvoiceValuesDTO.model_validate({**base, **changes})


def state(*flags: FlagDTO, **changes) -> InvoiceStateDTO:
    return InvoiceStateDTO(values=values(**changes), flags=list(flags))


def doubt(part: str, **other_values) -> FlagDTO:
    return FlagDTO(part=part, reasons=["reads_differ"], other_values=other_values)


def parts(result: InvoiceStateDTO) -> dict[str, list[str]]:
    return {flag.part: flag.reasons for flag in result.flags}


def test_a_good_invoice_has_no_problem():
    assert check(values()) == {}


def test_problems_are_found():
    assert check(values(total=D("83.3"))) == {"totals": {"maths"}}
    assert check(values(tax=None)) == {"totals": {"unreadable"}}
    assert check(values(date=None)) == {"date": {"unreadable"}}
    assert check(values(lines=[line()])) == {"line list": {"maths"}}
    assert check(values(lines=[line("11"), line("6", "2.75", "0", "16.5")])) == {
        "line 1": {"maths"}
    }


def test_typing_the_value_answers_the_question():
    before = state(doubt("date", date="2027-01-24"))
    after = apply_edit(before, values(date=date(2027, 1, 24)), set())
    assert (parts(after), after.values.date) == ({}, date(2027, 1, 24))


def test_confirming_answers_the_question_and_is_remembered():
    before = state(doubt("line 2", quantity=9))
    after = apply_edit(before, before.values, {"line 2"})
    assert (after.flags, after.confirmed) == ([], ["line 2"])
    again = apply_edit(after, values(supplier="Other"), set())
    assert (again.flags, again.confirmed) == ([], ["line 2"])


def test_changing_something_else_does_not_answer_the_question():
    before = state(doubt("line 2", quantity=9), doubt("date"))
    after = apply_edit(before, values(supplier="Other"), set())
    assert parts(after) == {"date": ["reads_differ"], "line 2": ["reads_differ"]}
    assert after.flags[1].other_values == {"quantity": 9}


def test_answering_one_of_two_doubts_in_a_part_leaves_the_other():
    before = state(doubt("totals", tax=8.3, shipping=2.0), tax=D("8.3"), total=D("42.8"))
    after = apply_edit(before, values(), set())
    assert [flag.other_values for flag in after.flags] == [{"shipping": 2.0}]


def test_a_typing_mistake_that_breaks_the_maths_is_asked_about():
    before = state(doubt("totals", total=38.8))
    after = apply_edit(before, values(total=D("83.3")), set())
    assert parts(after) == {"totals": ["maths"]}


def test_a_lira_total_that_lost_its_thousands():
    misread = state(FlagDTO(part="total_lbp", reasons=["maths"]), total_lbp=D("3427.85"))
    still = apply_edit(misread, values(supplier="Other", total_lbp=D("3427.85")), set())
    assert parts(still) == {"total_lbp": ["maths"]}
    assert parts(apply_edit(misread, values(total_lbp=D("3427850")), set())) == {}


def test_an_invoice_that_is_wrong_on_paper_can_be_confirmed():
    wrong = values(total=D("40"))
    after = apply_edit(state(FlagDTO(part="totals", reasons=["maths"])), wrong, {"totals"})
    assert after.flags == []


def test_a_confirmed_part_is_checked_again_when_it_changes():
    confirmed = apply_edit(state(), values(total=D("40")), {"totals"})
    after = apply_edit(confirmed, values(total=D("41")), set())
    assert (parts(after), after.confirmed) == ({"totals": ["maths"]}, [])


def test_removing_a_row_forgets_what_was_known_about_rows():
    before = state(doubt("line 2", quantity=9), doubt("line list"))
    before = before.model_copy(update={"confirmed": ["line 1"]})
    after = apply_edit(before, values(lines=[line()]), set())
    assert (parts(after), after.confirmed) == ({"line list": ["maths"]}, [])


def test_values_typed_from_nothing():
    empty = InvoiceStateDTO(values=InvoiceValuesDTO(), flags=[])
    assert apply_edit(empty, values(), set()).flags == []
    assert set(parts(apply_edit(empty, values(date=None, lines=[]), set()))) == {
        "date",
        "line list",
    }


def test_only_existing_parts_can_be_confirmed():
    with pytest.raises(InvalidChangeError) as error:
        apply_edit(state(), values(), {"line 2", "line 3", "everything"})
    assert error.value.details == ["everything", "line 3"]


def test_what_an_accounting_entry_needs():
    assert missing_values(values(invoice_number=None, total_lbp=None)) == []
    assert missing_values(values(supplier=None, currency=None)) == ["supplier", "currency"]
