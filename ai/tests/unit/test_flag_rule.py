from __future__ import annotations

from app.application.services.reading.flag_rule import find_flags, find_other_values
from app.application.services.reading.parser import parse_invoice
from tests.unit.fakes import invoice


def flags(first: dict, check: dict | None = None) -> dict:
    return find_flags(parse_invoice(first), parse_invoice(check or first))


def changed_line(index: int, **changes: object) -> dict:
    result = invoice()
    result["lines"][index].update(changes)
    return result


def test_two_equal_reads_that_add_up_raise_no_question():
    assert flags(invoice()) == {}


def test_each_value_the_reads_disagree_on_is_asked_about():
    for part, value in {
        "supplier": "شركة أخرى",
        "invoice_number": "0419",
        "date": "2027-01-24",
        "currency": "LBP",
        "total_lbp": 3427000,
    }.items():
        assert flags(invoice(), invoice(**{part: value})) == {part: ["reads_differ"]}


def test_an_unreadable_value_is_asked_about_even_if_both_reads_agree():
    assert flags(invoice(date=None)) == {"date": ["unreadable"]}
    assert flags(changed_line(1, quantity=None))["line 2"] == ["reads_differ", "unreadable"]


def test_a_quantity_that_does_not_fit_its_line():
    assert flags(changed_line(1, quantity=9)) == {"line 2": ["maths"]}


def test_a_wrong_line_total_also_breaks_the_sum():
    assert flags(changed_line(1, line_total=61.5)) == {"line 2": ["maths"], "line list": ["maths"]}


def test_totals_that_do_not_add_up():
    assert flags(invoice(total=83.3)) == {"totals": ["maths"]}


def test_a_lira_total_that_lost_its_thousands():
    """Both reads took ١٤٬٩٠١٬٧٥٠ for 14901.75, so comparing them says nothing."""
    assert flags(invoice(total_lbp=3427.85)) == {"total_lbp": ["maths"]}
    assert flags(invoice(total_lbp=57737.25)) == {}  # an old invoice, at 1507.5
    assert flags(invoice(total_lbp=0)) == {}
    assert flags(invoice(total_lbp=3427.85, currency="JPY")) == {}


def test_discount_and_rounding_are_part_of_the_maths():
    assert flags(invoice(rounding=0.2, total=38.5)) == {}
    assert flags(changed_line(0, unit_price=2, discount=6)) == {}


def test_a_missing_row():
    short = invoice()
    short["lines"].pop()
    assert flags(short) == {"line list": ["maths"]}
    assert flags(invoice(), short) == {
        "line list": ["reads_differ"],
        "line 2": ["reads_differ"],
    }


def test_an_invoice_without_lines_is_never_silent():
    assert "line list" in flags(invoice(lines=[], subtotal=0, tax=0, total=0))


def test_item_names_do_not_raise_questions():
    assert flags(invoice(), changed_line(0, description="مناديل")) == {}


def test_the_second_read_is_offered_as_a_choice():
    a, b = parse_invoice(invoice(date=None)), parse_invoice(changed_line(1, quantity=9))
    assert find_other_values(a, b) == {"date": {"date": "2027-01-14"}, "line 2": {"quantity": 9}}
    assert find_other_values(b, b) == {}
