from __future__ import annotations

import io

import pytest
from openpyxl import load_workbook
from sqlalchemy import text

from tests.integration.conftest import PNG, reading, together


async def rows(query: str) -> list:
    from app.core.container import container

    async with container.session_factory() as session:
        return list((await session.execute(text(query))).all())


async def test_an_easy_invoice_is_read_approved_and_exported(ali, ai):
    uploaded = await ali.upload()
    assert uploaded["status"] == "reading"
    path = f"/invoices/{uploaded['id']}"
    invoice = await ali.call("GET", path)
    assert (invoice["status"], invoice["flags"], ai.seen) == ("ready", [], [PNG])
    assert (invoice["total"], invoice["lines"][1]["unit_price"]) == ("38.3", "2.75")

    approved = await ali.call("POST", f"{path}/approve")
    assert (approved["status"], approved["approved_by"]) == ("approved", "ali")

    file = await ali.call("GET", f"/shops/{ali.shop}/export?month=2027-01")
    sheet = load_workbook(io.BytesIO(file.content)).active
    assert sheet["B2"].value == "مؤسسة النور للتجارة"
    assert (sheet["H2"].value, sheet["J2"].value) == (38.3, "ali")
    assert "January%202027.xlsx" in file.headers["content-disposition"]


async def test_nothing_in_doubt_can_be_approved(ali, ai):
    ai.flags, ai.other = {"line 2": ["reads_differ"]}, {"line 2": {"quantity": 9}}
    path = f"/invoices/{(await ali.upload())['id']}"
    invoice = await ali.call("GET", path)
    assert invoice["status"] == "needs_check"
    assert invoice["flags"][0]["other_values"] == {"quantity": 9}

    refused = await ali.call("POST", f"{path}/approve", 409)
    assert refused["error"]["code"] == "open_questions"
    assert refused["error"]["details"] == ["line 2"]

    checked = await ali.call("PATCH", path, json={"confirm": ["line 2"]})
    assert (checked["status"], checked["confirmed"]) == ("ready", ["line 2"])
    await ali.call("POST", f"{path}/approve")


async def test_correcting_a_value(ali, ai):
    ai.answer, ai.flags = reading(total=83.3), {"totals": ["maths"]}
    path = f"/invoices/{(await ali.upload())['id']}"
    wrong = await ali.call("PATCH", path, json={"total": "33.8"})
    assert (wrong["status"], wrong["flags"][0]["reasons"]) == ("needs_check", ["maths"])
    right = await ali.call("PATCH", path, json={"total": "38.3"})
    assert (right["status"], right["flags"], right["total"]) == ("ready", [], "38.3")
    # What the AI read stays, to measure it later
    assert await rows("SELECT ai_reading, ai_model FROM invoices") == [({"invoice": "raw"}, "fake")]


async def test_replacing_the_lines(ali, ai):
    path = f"/invoices/{(await ali.upload())['id']}"
    lines = (await ali.call("GET", path))["lines"]
    shorter = await ali.call("PATCH", path, json={"lines": lines[:1]})
    assert [f["part"] for f in shorter["flags"]] == ["line list"]
    back = await ali.call("PATCH", path, json={"lines": lines})
    assert (back["flags"], back["lines"]) == ([], lines)
    assert await rows("SELECT count(*) FROM invoice_lines") == [(2,)]


async def test_an_entry_needs_its_date_even_if_a_person_confirms(ali, ai):
    ai.answer, ai.flags = reading(date=None), {"date": ["unreadable"]}
    path = f"/invoices/{(await ali.upload())['id']}"
    await ali.call("PATCH", path, json={"confirm": ["date"]})
    refused = await ali.call("POST", f"{path}/approve", 409)
    assert (refused["error"]["code"], refused["error"]["details"]) == ("missing_values", ["date"])


@pytest.mark.parametrize(
    "body",
    [
        {"total": "abc"},
        {"total": "1.23456"},
        {"total": "NaN"},
        {"total": "1e30"},
        {"currency": "dollars"},
        {"date": "2027-13-01"},
        {"supplier": ""},
        {"status": "approved"},
        {"confirm": ["line 9"]},
    ],
)
async def test_changes_that_make_no_sense(ali, body):
    path = f"/invoices/{(await ali.upload())['id']}"
    before = await ali.call("GET", path)
    await ali.call("PATCH", path, 422, json=body)
    assert await ali.call("GET", path) == before


async def test_an_approved_invoice_is_locked_until_it_is_reopened(ali):
    path = f"/invoices/{(await ali.upload())['id']}"
    await ali.call("POST", f"{path}/reopen", 409)
    await ali.call("POST", f"{path}/approve")
    await ali.call("PATCH", path, 409, json={"total": "1"})
    await ali.call("POST", f"{path}/approve", 409)
    await ali.call("DELETE", path, 409)
    reopened = await ali.call("POST", f"{path}/reopen")
    assert (reopened["status"], reopened["approved_by"]) == ("ready", None)


async def test_a_failed_read_can_be_tried_again(ali, ai):
    ai.failure = "daily_limit"
    path = f"/invoices/{(await ali.upload())['id']}"
    failed = await ali.call("GET", path)
    assert (failed["status"], failed["failure"]) == ("failed", "daily_limit")
    await ali.call("POST", f"{path}/approve", 409)
    assert (await ali.call("PATCH", path, json={}))["status"] == "failed"

    ai.failure = None
    assert (await ali.call("POST", f"{path}/read-again"))["status"] == "reading"
    again = await ali.call("GET", path)
    assert (again["status"], again["failure"]) == ("ready", None)
    await ali.call("POST", f"{path}/read-again", 409)


async def test_a_failed_read_can_be_typed_by_hand(ali, ai):
    ai.failure = "crash"
    path = f"/invoices/{(await ali.upload())['id']}"
    assert (await ali.call("GET", path))["failure"] == "internal_error"
    typed = await ali.call("PATCH", path, json=reading())
    assert (typed["status"], typed["failure"]) == ("ready", None)
    await ali.call("POST", f"{path}/approve")


async def test_nothing_is_open_while_the_ai_works(ali, ai):
    from app.core.container import container

    async def meanwhile():
        assert container.engine.pool.checkedout() == 0
        invoice = (await ali.call("GET", f"/shops/{ali.shop}/invoices"))["items"][0]
        assert invoice["status"] == "reading"
        for method, path in (("PATCH", ""), ("POST", "/approve"), ("DELETE", "")):
            body = {"json": {"total": "1"}} if method == "PATCH" else {}
            await ali.call(method, f"/invoices/{invoice['id']}{path}", 409, **body)

    ai.during = meanwhile
    invoice = await ali.upload()
    assert (await ali.call("GET", f"/invoices/{invoice['id']}"))["status"] == "ready"


async def test_a_read_that_was_interrupted_does_not_hang_forever(ali):
    from app.application.iservices.iinvoice_reader import IInvoiceReader
    from app.core.container import container

    invoice = await ali.upload()
    async with container.session_factory() as session, session.begin():
        await session.execute(text("UPDATE invoices SET status = 'reading'"))
    assert await container.resolve(IInvoiceReader).fail_interrupted() == 1
    after = await ali.call("GET", f"/invoices/{invoice['id']}")
    assert (after["status"], after["failure"]) == ("failed", "interrupted")


async def test_two_people_approving_at_once(ali, person):
    rana = await person("rana", "accountant")
    await ali.call("POST", f"/shops/{ali.shop}/accountants", 201, json={"email": rana.email})
    path = f"/api/v1/invoices/{(await ali.upload())['id']}/approve"
    answers = await together(*(p._client.post(path, headers=p._headers) for p in (ali, rana)))
    assert sorted(a.status_code for a in answers) == [200, 409]


async def test_another_shop_sees_nothing(ali, person):
    invoice, omar = await ali.upload(), await person("omar")
    path = f"/invoices/{invoice['id']}"
    await omar.upload(ali.shop, status=404)
    for method, url in [
        ("GET", path),
        ("PATCH", path),
        ("DELETE", path),
        ("GET", f"{path}/photo"),
        ("DELETE", f"{path}/photo"),
        ("POST", f"{path}/approve"),
        ("POST", f"{path}/reopen"),
        ("POST", f"{path}/read-again"),
        ("GET", f"/shops/{ali.shop}/invoices"),
        ("GET", f"/shops/{ali.shop}/export?month=2027-01"),
    ]:
        body = {"json": {"total": "1"}} if method == "PATCH" else {}
        await omar.call(method, url, 404, **body)
    assert (await ali.call("GET", path))["status"] == "ready"


async def test_the_photo_can_be_seen_and_deleted(ali):
    path = f"/invoices/{(await ali.upload())['id']}"
    photo = await ali.call("GET", f"{path}/photo")
    assert (photo.content, photo.headers["content-type"]) == (PNG, "image/png")
    assert photo.headers["cache-control"] == "private, no-store"
    assert (await ali.call("DELETE", f"{path}/photo"))["has_photo"] is False
    await ali.call("GET", f"{path}/photo", 404)
    assert (await ali.call("GET", path))["total"] == "38.3"


async def test_deleting_an_invoice_deletes_its_photo_and_lines(ali):
    from app.core.config import get_settings

    path = f"/invoices/{(await ali.upload())['id']}"
    [(key,)] = await rows("SELECT photo_key FROM invoices")
    assert (get_settings().UPLOAD_DIR / key).exists()
    await ali.call("DELETE", path, 204)
    await ali.call("GET", path, 404)
    assert not (get_settings().UPLOAD_DIR / key).exists()
    assert await rows("SELECT count(*) FROM invoice_lines") == [(0,)]


async def test_files_that_are_not_photos(ali, ai):
    assert (await ali.upload(data=b"MZ not a photo", status=422))["error"]["code"] == "bad_file"
    big = await ali.upload(data=PNG + b"x" * (10 * 1024 * 1024), status=422)
    assert "larger than 10 MB" in big["error"]["message"]
    assert (ai.seen, await rows("SELECT id FROM invoices")) == ([], [])


async def test_the_list_by_month_and_status(ali, ai):
    first = await ali.upload()
    ai.answer["date"] = "2027-02-28"
    ai.flags = {"supplier": ["reads_differ"]}
    second = await ali.upload()
    path = f"/shops/{ali.shop}/invoices"

    async def ids(query: str) -> list[int]:
        return [i["id"] for i in (await ali.call("GET", path + query))["items"]]

    assert await ids("") == [first["id"], second["id"]]
    assert await ids("?month=2027-01") == [first["id"]]
    assert await ids("?month=2027-02") == [second["id"]]
    assert await ids("?month=2027-03") == []
    assert await ids("?status=needs_check") == [second["id"]]
    page = await ali.call("GET", f"{path}?page=2&page_size=1")
    assert ([i["id"] for i in page["items"]], page["total"]) == ([second["id"]], 2)


async def test_only_approved_invoices_reach_excel(ali, ai):
    approved = await ali.upload()
    await ali.call("POST", f"/invoices/{approved['id']}/approve")
    await ali.upload()
    file = await ali.call("GET", f"/shops/{ali.shop}/export?month=2027-01")
    sheet = load_workbook(io.BytesIO(file.content)).active
    assert [row[0].value for row in sheet.iter_rows(min_row=3)] == ["Total USD"]


async def test_no_digit_of_a_long_amount_is_lost(ali, ai):
    ai.answer = reading(total=38.3, total_lbp=123456789012.25)
    ai.answer["lines"][0]["unit_price"] = 1.5004
    path = f"/invoices/{(await ali.upload())['id']}"
    invoice = await ali.call("GET", path)
    assert invoice["total_lbp"] == "123456789012.25"
    assert invoice["lines"][0]["unit_price"] == "1.5004"
