from __future__ import annotations

import io

import pytest
from openpyxl import load_workbook

from tests.integration.conftest import reading, together


async def two(ali, ai, **changes) -> tuple[dict, dict]:
    """The easy invoice, then a second one read as the same but for `changes`."""
    first = await ali.upload()
    ai.answer = reading(**changes)
    second = await ali.upload()
    return tuple([await ali.call("GET", f"/invoices/{i['id']}") for i in (first, second)])


async def test_both_copies_show_the_warning(ali, ai):
    first, second = await two(ali, ai)
    assert first["possible_duplicate_of"] == [second["id"]]
    assert second["possible_duplicate_of"] == [first["id"]]
    items = (await ali.call("GET", f"/shops/{ali.shop}/invoices"))["items"]
    assert [i["possible_duplicate_of"] for i in items] == [[second["id"]], [first["id"]]]


@pytest.mark.parametrize(
    "changes",
    [
        {"invoice_number": "INV-٤١٧"},
        {"supplier": "Al Nour", "date": "2027-01-15"},  # the number is enough
        {"invoice_number": None},  # the supplier and the day are enough
        {"invoice_number": "0471", "supplier": "مؤسسه  النور للتجاره"},
    ],
)
async def test_the_same_invoice_read_a_little_differently(ali, ai, changes):
    first, second = await two(ali, ai, **changes)
    assert second["possible_duplicate_of"] == [first["id"]]


@pytest.mark.parametrize(
    "changes",
    [
        {"total": 38.4},
        {"currency": "LBP"},
        {"invoice_number": "0418", "date": "2027-01-15"},  # the same order the next day
        {"invoice_number": "0418", "supplier": "Al Amal"},
        {"invoice_number": None, "supplier": None},
        {"total": None},
    ],
)
async def test_a_different_invoice(ali, ai, changes):
    first, second = await two(ali, ai, **changes)
    assert first["possible_duplicate_of"] == second["possible_duplicate_of"] == []


async def test_numbers_without_digits_are_not_the_same_number(ali, ai):
    ai.answer = reading(invoice_number="A", supplier="One")
    await ali.upload()
    ai.answer = reading(invoice_number="B", supplier="Two")
    second = await ali.upload()
    second = await ali.call("GET", f"/invoices/{second['id']}")
    assert second["possible_duplicate_of"] == []


async def test_another_shop_can_have_the_same_invoice(ali, person):
    omar = await person("omar")
    await ali.upload()
    invoice = await omar.upload()
    path = f"/invoices/{invoice['id']}"
    assert (await omar.call("GET", path))["possible_duplicate_of"] == []
    await omar.call("POST", f"{path}/approve")


async def test_the_second_copy_cannot_be_approved_and_is_not_in_excel(ali, ai):
    first, second = await two(ali, ai)
    await ali.call("POST", f"/invoices/{first['id']}/approve")
    refused = await ali.call("POST", f"/invoices/{second['id']}/approve", 409)
    assert refused["error"]["code"] == "possible_duplicate"
    assert refused["error"]["details"] == [first["id"]]

    file = await ali.call("GET", f"/shops/{ali.shop}/export?month=2027-01")
    sheet = load_workbook(io.BytesIO(file.content)).active
    assert [row[7].value for row in sheet.iter_rows(min_row=2)] == [38.3, 38.3]  # one, and total

    await ali.call("DELETE", f"/invoices/{second['id']}", 204)
    first = await ali.call("GET", f"/invoices/{first['id']}")
    assert first["possible_duplicate_of"] == []


async def test_a_person_can_say_they_are_different(ali, ai):
    first, second = await two(ali, ai)
    await ali.call("POST", f"/invoices/{first['id']}/approve")
    path = f"/invoices/{second['id']}"
    answered = await ali.call("PATCH", path, json={"not_duplicate_of": [first["id"]]})
    assert (answered["possible_duplicate_of"], answered["status"]) == ([], "ready")
    await ali.call("POST", f"{path}/approve")
    # Answered for both
    first = await ali.call("GET", f"/invoices/{first['id']}")
    assert first["possible_duplicate_of"] == []

    # A third copy is a new question
    third = await ali.upload()
    refused = await ali.call("POST", f"/invoices/{third['id']}/approve", 409)
    assert refused["error"]["details"] == [first["id"], second["id"]]


async def test_only_the_shown_copies_can_be_answered(ali, ai):
    first, second = await two(ali, ai, total=50)
    path = f"/invoices/{second['id']}"
    for wrong in (first["id"], second["id"], 999):
        await ali.call("PATCH", path, 422, json={"not_duplicate_of": [wrong]})


async def test_correcting_a_value_can_reveal_a_copy(ali, ai):
    first, second = await two(ali, ai, total=83.3)
    await ali.call("POST", f"/invoices/{first['id']}/approve")
    path = f"/invoices/{second['id']}"
    fixed = await ali.call("PATCH", path, json={"total": "38.3"})
    assert fixed["possible_duplicate_of"] == [first["id"]]
    await ali.call("POST", f"{path}/approve", 409)


async def test_two_copies_approved_at_the_same_moment(ali, person, ai):
    rana = await person("rana", "accountant")
    await ali.call("POST", f"/shops/{ali.shop}/accountants", 201, json={"email": rana.email})
    for _ in range(5):
        pair = await two(ali, ai)
        answers = await together(
            *(
                p._client.post(f"/api/v1/invoices/{i['id']}/approve", headers=p._headers)
                for p, i in zip((ali, rana), pair, strict=True)
            )
        )
        assert sorted(a.status_code for a in answers) == [200, 409]
        for invoice, answer in zip(pair, answers, strict=True):
            path = f"/invoices/{invoice['id']}"
            if answer.status_code == 200:
                await ali.call("POST", f"{path}/reopen")
            await ali.call("DELETE", path, 204)
