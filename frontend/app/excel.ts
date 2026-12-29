import writeExcelFile, { type Row } from 'write-excel-file/browser';
import { sum, type Values } from './invoice/ask';
import type { Lang } from './ui/core';

const AMOUNT = '#,##0.00', LIRA = '#,##0', HEAD = '#ffe6f1';

/** One row for each invoice, with the headings in the language of the reader. */
export async function makeExcel(invoices: Values[], lang: Lang): Promise<Blob> {
  const ar = lang === 'ar';
  const heads: [string, string, number][] = [
    ['Date', 'التاريخ', 13], ['Supplier', 'المورّد', 42], ['Invoice', 'رقم الفاتورة', 16], ['Currency', 'العملة', 11], ['Subtotal', 'المجموع قبل الضريبة', 20],
    ['VAT', 'الضريبة', 13], ['Shipping and rounding', 'النقل والتدوير', 22], ['Total', 'المجموع العام', 16], ['Total LBP', 'المجموع بالليرة', 20],
  ];
  const text = (value: string | null) => (value ? { value, type: String } : null); // the number 0417 keeps its zero
  const number = (value: string | null, format: string) => (value === null ? null : { value: Number(value), type: Number, format });
  const rows = invoices.map((v): Row => {
    const inLira = v.currency === 'LBP', amount = (value: string | null) => number(value, inLira ? LIRA : AMOUNT), lira = inLira ? v.total : v.total_lbp;
    return [
      v.date ? { value: new Date(`${v.date}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' } : null, text(v.supplier), text(v.invoice_number), text(v.currency),
      amount(v.subtotal), amount(v.tax), amount(sum([v.shipping, v.rounding])), amount(v.total), number(lira === '0' ? null : lira, LIRA),
    ];
  });
  const head: Row = heads.map(([en, arabic]) => ({ value: ar ? arabic : en, fontWeight: 'bold' as const, backgroundColor: HEAD }));
  return writeExcelFile([head, ...rows], { sheet: ar ? 'الفواتير' : 'Invoices', columns: heads.map(([, , width]) => ({ width })), stickyRowsCount: 1, rightToLeft: ar }).toBlob();
}

export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
