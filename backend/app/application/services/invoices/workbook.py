from __future__ import annotations

import io
from collections import defaultdict
from datetime import date
from decimal import Decimal

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.application.dtos.invoice_dto import InvoiceDTO

_HEADERS = ["Date", "Supplier", "Invoice", "Currency", "Subtotal", "VAT", "Shipping and rounding",
            "Total", "Total LBP", "Checked by"]  # fmt: skip
_WIDTHS = [12, 36, 16, 10, 16, 14, 22, 16, 18, 20]
_AMOUNTS = range(5, 10)  # columns E to I
_GREEN = PatternFill("solid", start_color="1A6B47")
_ZERO = Decimal(0)


def month_workbook(invoices: list[InvoiceDTO], month: date) -> bytes:
    """The Excel file the accountant downloads: one row per approved invoice."""
    book = Workbook()
    sheet = book.active
    sheet.title = f"{month:%B %Y}"
    sheet.append(_HEADERS)
    for cell in sheet[1]:
        cell.font, cell.fill = Font(bold=True, color="FFFFFF"), _GREEN
    for i, width in enumerate(_WIDTHS, 1):
        sheet.column_dimensions[get_column_letter(i)].width = width
    sheet.freeze_panes = "A2"

    sums: dict[str, list[Decimal]] = defaultdict(lambda: [_ZERO] * len(_AMOUNTS))
    for invoice in invoices:
        values, currency = invoice.values, invoice.values.currency or ""
        lira = values.total if currency == "LBP" else values.total_lbp
        other = (values.shipping or _ZERO) + (values.rounding or _ZERO)
        amounts = [values.subtotal, values.tax, other, values.total, lira or None]
        sums[currency] = [
            old + (new or _ZERO) for old, new in zip(sums[currency], amounts, strict=True)
        ]
        names = [values.supplier, values.invoice_number, currency]
        sheet.append([values.date, *names, *amounts, invoice.approved_by])
        for column in (2, 3, 4, 10):
            # Text from a paper invoice must stay text: "=1+1" would run as a formula.
            cell = sheet.cell(sheet.max_row, column)
            if cell.value is not None:
                cell.data_type = "s"
        sheet.cell(sheet.max_row, 1).number_format = "dd/mm/yyyy"
        sheet.cell(sheet.max_row, 2).alignment = Alignment(readingOrder=0)

    for currency in sorted(sums):
        sheet.append([f"Total {currency}", None, None, currency, *sums[currency], None])
        for cell in sheet[sheet.max_row]:
            cell.font = Font(bold=True)
    for row in sheet.iter_rows(min_row=2, min_col=_AMOUNTS[0], max_col=_AMOUNTS[-1]):
        for cell in row:
            cell.number_format = "#,##0.00"

    out = io.BytesIO()
    book.save(out)
    return out.getvalue()
