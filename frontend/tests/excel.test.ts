import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import type { ExportRow } from '../app/api';
import { fileName, makeExcel, rowOf } from '../app/excel';
import type { Values } from '../app/invoice/ask';
import type { Lang } from '../app/ui/core';

const row = (more: Partial<ExportRow> = {}): ExportRow => ({
  id: 7, date: '2027-01-14', supplier: 'مؤسسة النور', invoice_number: '0417', currency: 'USD', subtotal: '34.5', tax: '3.8', shipping_and_rounding: '0', total: '38.3', total_lbp: null, checked_by: 'Rana', ...more,
});
const total = (currency: string, value: string, total_lbp = '0') => ({ currency, subtotal: value, tax: '0', shipping_and_rounding: '0', total: value, total_lbp });

/** What a spreadsheet reads: each cell as "s 0417" (text), "n 38.3" (number) or "f HYPERLINK(…)". */
async function open(rows: Parameters<typeof makeExcel>[0], totals: Parameters<typeof makeExcel>[1] = [], lang: Lang = 'en', site?: string) {
  const parts = unzipSync(new Uint8Array(await (await makeExcel(rows, totals, lang, site)).arrayBuffer())), read = (name: string) => strFromU8(parts[name]!);
  const plain = (s: string) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, c: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[c]!);
  const texts = [...read('xl/sharedStrings.xml').matchAll(/<si><t[^>]*>([^<]*)<\/t><\/si>/g)].map((m) => plain(m[1]!)), sheet = read('xl/worksheets/sheet1.xml'), cells: Record<string, string> = {};
  for (const [, at, more, inner] of sheet.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/g)) {
    const value = inner?.match(/<v>(.*?)<\/v>/)?.[1], formula = inner?.match(/<f>(.*?)<\/f>/)?.[1];
    if (value !== undefined) cells[at!] = formula ? `f ${plain(formula)}` : more!.includes('t="s"') ? `s ${texts[Number(value)]}` : `n ${value}`;
  }
  return { cells, sheet };
}

test('dates and amounts are real ones, and the number of an invoice keeps its zero', async () => {
  const { cells, sheet } = await open([row({ total_lbp: '3427850' })], [], 'en', 'https://akeed.pages.dev/en/app/invoices');
  expect(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].map((c) => cells[`${c}2`])).toEqual([
    'n 46401', 's مؤسسة النور', 's 0417', 's USD', 'n 34.5', 'n 3.8', 'n 0', 'n 38.3', 'n 3427850', 's Rana', 'f HYPERLINK("https://akeed.pages.dev/en/app/invoices/7","Open")',
  ]);
  expect(cells.A1).toBe('s Date');
  expect(sheet).toContain('ySplit="1"');
  expect(sheet).not.toContain('rightToLeft="1"');
});

test('a text on the paper never becomes a formula', async () => {
  const { cells } = await open([row({ supplier: '=HYPERLINK("https://bad.example","x")', invoice_number: '+1 & <b>' })]);
  expect([cells.B2, cells.C2]).toEqual(['s =HYPERLINK("https://bad.example","x")', 's +1 & <b>']);
});

test('one total for each currency, a line below the invoices', async () => {
  const rows = [row({ total_lbp: '3427850' }), row({ id: 8 }), row({ id: 9, currency: 'LBP', total: '14901750', total_lbp: '14901750' })];
  const { cells, sheet } = await open(rows, [total('USD', '76.6', '3427850'), total('LBP', '14901750', '14901750')], 'ar', 'https://akeed.pages.dev/ar/app/invoices');
  expect(Object.keys(cells).filter((at) => at.endsWith('5'))).toEqual([]);
  expect([cells.B6, cells.D6, cells.H6]).toEqual(['s المجموع', 's USD', 'n 76.6']);
  expect(cells.I6).toBeUndefined(); // one of the two did not say its lira total
  expect([cells.D7, cells.H7, cells.I7]).toEqual(['s LBP', 'n 14901750', 'n 14901750']);
  expect(sheet).toContain('rightToLeft="1"');
});

test('the lira total of the dollars, when every invoice says it', async () => {
  const { cells } = await open([row({ total_lbp: '3427850' }), row({ total_lbp: '1000000' })], [total('USD', '76.6', '4427850')]);
  expect(cells.I5).toBe('n 4427850');
});

test('a guest gets one row, without a total and without a link', async () => {
  const values: Values = { supplier: 'Cedar', invoice_number: null, date: null, currency: 'LBP', lines: [], subtotal: '100', tax: '11', shipping: '2', rounding: '-0.5', total: '112.5', total_lbp: '0' };
  const { cells } = await open([rowOf(values)]);
  expect([cells.A2, cells.B2, cells.C2, cells.G2, cells.H2, cells.I2]).toEqual([undefined, 's Cedar', undefined, 'n 1.5', 'n 112.5', 'n 112.5']);
  expect(Object.keys(cells).filter((at) => /^[JK]|3$/.test(at))).toEqual([]);
});

test('the name of the file is one that every computer takes', () => {
  expect(fileName('محل أبو سامر 2027-01')).toBe('محل أبو سامر 2027-01.xlsx');
  expect(fileName(' A/B: "C"?\n 2027-01')).toBe('A B C 2027-01.xlsx');
  expect(fileName('Akeed ')).toBe('Akeed.xlsx');
});
