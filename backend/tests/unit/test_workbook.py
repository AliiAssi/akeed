from __future__ import annotations

import io
from datetime import UTC, date, datetime
from decimal import Decimal as D

from openpyxl import load_workbook

from app.application.dtos.invoice_dto import InvoiceDTO, InvoiceStatus
from app.application.services.invoices.workbook import month_workbook
from tests.unit.test_checks import values

JANUARY = date(2027, 1, 1)


def approved(**changes) -> InvoiceDTO:
    return InvoiceDTO(
        id=1,
        shop_id=1,
        status=InvoiceStatus.APPROVED,
        values=values(**changes),
        flags=[],
        approved_by="Rana",
        created_at=datetime.now(UTC),
    )


def rows(*invoices: InvoiceDTO) -> list[tuple]:
    book = load_workbook(io.BytesIO(month_workbook(list(invoices), JANUARY)))
    assert book.sheetnames == ["January 2027"]
    return list(book.active.iter_rows(values_only=True))


def test_one_row_per_invoice_and_a_total_per_currency():
    header, usd, lbp, total_lbp, total_usd = rows(
        approved(shipping=D("2"), rounding=D("-0.05"), total=D("40.25"), total_lbp=D("3602375")),
        approved(currency="LBP", total=D("5216000")),
    )
    assert header[0] == "Date"
    assert usd == (datetime(2027, 1, 14), "مؤسسة النور للتجارة", "0417", "USD", 34.5, 3.8, 1.95,
                   40.25, 3602375, "Rana")  # fmt: skip
    assert lbp[7:9] == (5216000, 5216000)
    assert total_lbp[:4] == ("Total LBP", None, None, "LBP")
    assert total_usd[4:9] == (34.5, 3.8, 1.95, 40.25, 3602375)


def test_text_from_an_invoice_never_becomes_a_formula():
    book = load_workbook(
        io.BytesIO(month_workbook([approved(supplier="=1+1", invoice_number="=A1")], JANUARY))
    )
    assert [(c.value, c.data_type) for c in book.active[2][1:3]] == [("=1+1", "s"), ("=A1", "s")]


def test_an_invoice_number_keeps_its_zeros():
    assert rows(approved(invoice_number="0007"))[1][2] == "0007"


def test_an_empty_month_is_still_a_file():
    assert len(rows()) == 1
