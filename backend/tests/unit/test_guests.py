from __future__ import annotations

from decimal import Decimal

import pytest

from app.application.services.guest.samples import NUMBERS, sample_photo, saved_reading
from app.application.services.invoices.files import file_type
from app.presentation.guests import normal_ip

# What is printed on the three pages of scripts/make_guest_samples.py
PRINTED = {
    1: ("2048", "2026-12-16", "166.5", "14901750", 4, []),
    2: ("INV-1093", "2026-12-03", "204.8", "0", 4, []),
    3: ("KC-317", "2026-12-21", "82.03", "0", 3, ["line 2"]),  # the page has a mistake there
}


@pytest.mark.parametrize("number", NUMBERS)
def test_the_saved_readings_are_what_the_samples_say(number):
    assert file_type(sample_photo(number)) == "image/png"
    reading = saved_reading(number)
    invoice_number, date, total, total_lbp, lines, yellow = PRINTED[number]
    assert reading.values.invoice_number == invoice_number
    assert reading.values.date.isoformat() == date
    assert reading.values.currency == "USD"
    assert reading.values.total == Decimal(total)
    assert reading.values.total_lbp == Decimal(total_lbp)
    assert len(reading.values.lines) == lines
    assert [flag.part for flag in reading.flags] == yellow


@pytest.mark.parametrize(
    ("text", "counted_as"),
    [
        ("203.0.113.7", "203.0.113.7"),
        (" 203.0.113.7 ", "203.0.113.7"),
        ("::ffff:203.0.113.7", "203.0.113.7"),
        ("2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"),
        ("2001:db8:1:2:bbbb::9", "2001:db8:1:2::/64"),
        ("2001:db8:1:3::1", "2001:db8:1:3::/64"),
        ("", "unknown"),
        ("a" * 5000, "unknown"),
    ],
)
def test_one_connection_counts_once(text, counted_as):
    assert normal_ip(text) == counted_as
