import { expect, test } from 'vitest';
import type { InvoiceDTO } from '../src/application/dtos/invoice-dto.ts';
import { findFlags, findOtherValues } from '../src/application/services/reading/flag-rule.ts';
import { parseInvoice } from '../src/application/services/reading/parser.ts';
import { invoice } from './fakes.ts';

const parsed = (raw: unknown) => parseInvoice(raw) as InvoiceDTO;
const flags = (first: unknown, check: unknown = first) => findFlags(parsed(first), parsed(check));

function changedLine(index: number, changes: Record<string, unknown>) {
  const result = invoice();
  Object.assign(result.lines[index] as object, changes);
  return result;
}

test('two equal reads that add up raise no question', () => {
  expect(flags(invoice())).toEqual({});
});

test.each([
  ['supplier', 'شركة أخرى'],
  ['invoice_number', '0419'],
  ['date', '2027-01-24'],
  ['currency', 'LBP'],
  ['total_lbp', 3427000],
])('the reads disagree on %s', (part, value) => {
  expect(flags(invoice(), invoice({ [part]: value }))).toEqual({ [part]: ['reads_differ'] });
});

test('an unreadable value is asked about even if both reads agree', () => {
  expect(flags(invoice({ date: null }))).toEqual({ date: ['unreadable'] });
  expect(flags(changedLine(1, { quantity: null }))['line 2']).toEqual(['reads_differ', 'unreadable']);
});

test('a quantity that does not fit its line', () => {
  expect(flags(changedLine(1, { quantity: 9 }))).toEqual({ 'line 2': ['maths'] });
});

test('a wrong line total also breaks the sum', () => {
  expect(flags(changedLine(1, { line_total: 61.5 }))).toEqual({ 'line 2': ['maths'], 'line list': ['maths'] });
});

test('totals that do not add up', () => {
  expect(flags(invoice({ total: 83.3 }))).toEqual({ totals: ['maths'] });
});

test('a lira total that lost its thousands', () => {
  // Both reads took ١٤٬٩٠١٬٧٥٠ for 14901.75, so comparing them says nothing.
  expect(flags(invoice({ total_lbp: 3427.85 }))).toEqual({ total_lbp: ['maths'] });
  expect(flags(invoice({ total_lbp: 57737.25 }))).toEqual({}); // an old invoice, at 1507.5
  expect(flags(invoice({ total_lbp: 0 }))).toEqual({});
  expect(flags(invoice({ total_lbp: 3427.85, currency: 'JPY' }))).toEqual({});
});

test('discount and rounding are part of the maths', () => {
  expect(flags(invoice({ rounding: 0.2, total: 38.5 }))).toEqual({});
  expect(flags(changedLine(0, { unit_price: 2, discount: 6 }))).toEqual({});
});

test('a missing row', () => {
  const short = invoice();
  short.lines.pop();
  expect(flags(short)).toEqual({ 'line list': ['maths'] });
  expect(flags(invoice(), short)).toEqual({ 'line list': ['reads_differ'], 'line 2': ['reads_differ'] });
});

test('an invoice without lines is never silent', () => {
  expect(flags(invoice({ lines: [], subtotal: 0, tax: 0, total: 0 }))).toHaveProperty(['line list']);
});

test('item names do not raise questions', () => {
  expect(flags(invoice(), changedLine(0, { description: 'مناديل' }))).toEqual({});
});

test('the second read is offered as a choice', () => {
  const [a, b] = [parsed(invoice({ date: null })), parsed(changedLine(1, { quantity: 9 }))];
  expect(findOtherValues(a, b)).toEqual({ date: { date: '2027-01-14' }, 'line 2': { quantity: 9 } });
  expect(findOtherValues(b, b)).toEqual({});
});
