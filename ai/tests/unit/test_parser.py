from __future__ import annotations

import json

import pytest

from app.application.services.reading.parser import (
    parse_reply,
    plain,
    plain_number,
    to_currency,
    to_date,
    to_number,
)
from tests.unit.fakes import invoice


@pytest.mark.parametrize(
    ("printed", "value"),
    [
        ("١٬٢٣٤٫٥٠", 1234.5),
        ("1,234.50", 1234.5),
        ("1.234,50", 1234.5),
        ("20 288,90", 20288.9),
        ("٨,٥٣٩,٠٥", 8539.05),
        ("5,216,000", 5216000.0),
        ("٥٬٢١٦٬٠٠٠ ل.ل.", 5216000.0),
        ("د.إ 1,234", 1234.0),
        ("$.50", 0.5),
        ("-0.02", -0.02),
        (5, 5.0),
        ("-", None),
        (True, None),
        (float("nan"), None),
        (None, None),
    ],
)
def test_numbers(printed, value):
    assert to_number(printed) == value


@pytest.mark.parametrize(
    ("printed", "code"),
    [
        ("$", "USD"),
        ("usd", "USD"),
        ("ل.ل.", "LBP"),
        ("L.L.", "LBP"),
        ("\u200fد.إ\u200f", "AED"),
        ("د.أ", "JOD"),
        ("DH", None),  # Emirates or Morocco
        ("DHS", None),
        ("£", None),
        ("", None),
        (None, None),
    ],
)
def test_currency(printed, code):
    assert to_currency(printed) == code


def test_a_date_that_does_not_exist_is_unreadable():
    assert to_date("٢٠٢٧-٠١-١٤") == "2027-01-14"
    assert to_date("2027-13-40") is None
    assert to_date("14/01/2027") is None


def test_same_name_and_number_in_different_spelling():
    assert plain("شركة الأمل") == plain("شركه الامل")
    assert plain_number("INV-٣٨٥٦٤") == plain_number("38564-INV")
    assert plain_number("A-B") != plain_number("A-C")


def test_reply_with_text_around_it():
    reply = parse_reply("Here you go:\n```json\n" + json.dumps(invoice()) + "\n```")
    assert reply is not None
    assert reply.total == 38.3
    assert reply.lines[1].description == "صابون سائل"


def test_arabic_digits_outside_quotes_are_still_readable():
    reply = parse_reply('{"lines": [{"quantity": ٣, "line_total": ٣٠٨٧}], "total": ٣٠٨٧}')
    assert reply is not None
    assert (reply.lines[0].quantity, reply.total) == (3.0, 3087.0)


@pytest.mark.parametrize("text", ["", "sorry", "{", "[]", '{"lines": null}', '{"total": 3}'])
def test_unusable_replies(text):
    assert parse_reply(text) is None
