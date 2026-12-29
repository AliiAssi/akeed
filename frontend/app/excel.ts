import writeExcelFile, { type Row } from 'write-excel-file/browser';
import type { ExportRow, MonthExport } from './api';
import { sum, type Values } from './invoice/ask';
import type { Lang } from './ui/core';

type Amounts = Pick<ExportRow, 'subtotal' | 'tax' | 'shipping_and_rounding' | 'total' | 'total_lbp'>;
/** `id` and `checked_by`: only for an invoice that is saved in Akeed. */
type ExcelRow = Omit<ExportRow, 'id' | 'checked_by'> & Partial<ExportRow>;

const AMOUNT = '#,##0.00', LIRA = '#,##0', TEXT = '@', FILL = { fontWeight: 'bold' as const, backgroundColor: '#ffe6f1' };
const HEADS: [en: string, ar: string, width: number][] = [
  ['Date', 'التاريخ', 13], ['Supplier', 'المورّد', 42], ['Invoice', 'رقم الفاتورة', 16], ['Currency', 'العملة', 11], ['Subtotal', 'المجموع قبل الضريبة', 20],
  ['VAT', 'الضريبة', 13], ['Shipping and rounding', 'النقل والتدوير', 22], ['Total', 'المجموع العام', 16], ['Total LBP', 'المجموع بالليرة', 20],
  ['Checked by', 'راجعها', 24], ['Photo', 'الصورة', 10],
];

const text = (value: string | null | undefined) => (value ? { value, type: String, format: TEXT } : null); // the number 0417 keeps its zero
const number = (value: string | null, format: string) => (value === null ? null : { value: Number(value), type: Number, format });
function amounts(row: Amounts, currency: string | null) {
  const amount = (value: string | null) => number(value, currency === 'LBP' ? LIRA : AMOUNT);
  return [amount(row.subtotal), amount(row.tax), amount(row.shipping_and_rounding), amount(row.total), number(row.total_lbp, LIRA)];
}

/** One row for each invoice, then one total for each currency. In the language of the reader. `site` starts the link to each photo. */
export async function makeExcel(rows: ExcelRow[], totals: MonthExport['totals'], lang: Lang, site?: string): Promise<Blob> {
  const ar = lang === 'ar', heads = site ? HEADS : HEADS.slice(0, -2);
  const body = rows.map((r): Row => [
    r.date ? { value: new Date(`${r.date}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' } : null, text(r.supplier), text(r.invoice_number), text(r.currency), ...amounts(r, r.currency),
    ...(site ? [text(r.checked_by), { value: ar ? 'فتح' : 'Open', type: String, formula: `HYPERLINK("${site}/${r.id}","${ar ? 'فتح' : 'Open'}")`, textColor: '#a3154f', textDecoration: { underline: true as const } }] : []),
  ]);
  const sums = totals.map((t): Row => {
    // Not every invoice in dollars says its lira total. A sum of only some of them would mislead.
    const all = rows.every((r) => r.currency !== t.currency || r.total_lbp !== null);
    const cells = [null, text(ar ? 'المجموع' : 'Total'), null, text(t.currency), ...amounts({ ...t, total_lbp: all ? t.total_lbp : null }, t.currency), ...heads.slice(9).map(() => null)];
    return cells.map((cell) => ({ ...cell, ...FILL }));
  });
  const head: Row = heads.map(([en, arabic], i) => ({ value: ar ? arabic : en, ...FILL, ...(i > 3 && i < 9 && { align: 'right' as const }) }));
  return writeExcelFile([head, ...body, ...(sums.length ? [[], ...sums] : [])], { sheet: ar ? 'الفواتير' : 'Invoices', columns: heads.map(([, , width]) => ({ width })), stickyRowsCount: 1, rightToLeft: ar }).toBlob();
}

/** The invoice of a guest, which is saved nowhere. The same rules as the export of the API. */
export function rowOf({ date, supplier, invoice_number, currency, subtotal, tax, shipping, rounding, total, total_lbp }: Values): ExcelRow {
  const lira = currency === 'LBP' ? total : total_lbp;
  return { date, supplier, invoice_number, currency, subtotal, tax, shipping_and_rounding: sum([shipping ?? '0', rounding ?? '0']), total, total_lbp: lira === '0' ? null : lira };
}

/** Without the signs that Windows refuses in the name of a file. */
export const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()}.xlsx`;

export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
