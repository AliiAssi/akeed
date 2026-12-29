import { findProblems } from '@akeed/shared/rules';
import { expect, test } from 'vitest';
import type { FlagDTO, InvoiceStateDTO, LineDTO, ValuesDTO } from '../src/application/dtos/invoice-dto.ts';
import { applyEdit, exact, missingValues } from '../src/application/services/invoices/checks.ts';
import { emptyValues } from '../src/application/services/invoices/values.ts';
import { InvalidChangeError } from '../src/core/exceptions.ts';
import oldEdits from './fixtures/old-edits.json';

const line = (quantity = '12', unit_price = '1.5', discount = '0', line_total = '18'): LineDTO => ({
  description: null, quantity, unit_price, discount, line_total,
});
const second = line('6', '2.75', '0', '16.5');

const values = (changes: Partial<ValuesDTO> = {}): ValuesDTO => ({
  supplier: 'مؤسسة النور للتجارة', invoice_number: '0417', date: '2027-01-14', currency: 'USD', lines: [line(), second],
  subtotal: '34.5', tax: '3.8', shipping: '0', rounding: '0', total: '38.3', total_lbp: '0', ...changes,
});
const state = (flags: FlagDTO[] = [], changes: Partial<ValuesDTO> = {}): InvoiceStateDTO => ({
  values: values(changes), flags, confirmed: [],
});
const doubt = (part: string, other_values: FlagDTO['other_values'] = {}): FlagDTO => ({
  part, reasons: ['reads_differ'], other_values,
});
const maths = (part: string): FlagDTO => ({ part, reasons: ['maths'], other_values: {} });
const parts = ({ flags }: InvoiceStateDTO) => Object.fromEntries(flags.map((flag) => [flag.part, flag.reasons]));
const check = (v: ValuesDTO) =>
  Object.fromEntries([...findProblems(v, exact)].map(([part, reasons]) => [part, [...reasons]]));

/** Every edit, checked by the old Python code. 150 are in git, more through OLD_EDITS=path. */
test('the same yellow marks as before', async () => {
  const path = process.env.OLD_EDITS;
  const edits = path ? (await import(/* @vite-ignore */ path)).default : oldEdits;
  expect(edits.length).toBeGreaterThanOrEqual(150);
  for (const { before, values: now, confirm, after, problems, missing } of edits as any[]) {
    let result: unknown;
    try {
      const { flags, confirmed } = applyEdit(before, now, confirm);
      result = { flags, confirmed };
    } catch (error) {
      if (!(error instanceof InvalidChangeError)) throw error;
      result = { error: error.details };
    }
    expect(result).toEqual(after);
    expect(Object.fromEntries([...findProblems(now as ValuesDTO, exact)].map(([k, v]) => [k, [...v].sort()]))).toEqual(problems);
    expect(missingValues(now)).toEqual(missing);
  }
});

test('problems are found', () => {
  expect(check(values())).toEqual({});
  expect(check(values({ total: '83.3' }))).toEqual({ totals: ['maths'] });
  expect(check(values({ tax: null }))).toEqual({ totals: ['unreadable'] });
  expect(check(values({ date: null }))).toEqual({ date: ['unreadable'] });
  expect(check(values({ lines: [line()] }))).toEqual({ 'line list': ['maths'] });
  expect(check(values({ lines: [line('11'), second] }))).toEqual({ 'line 1': ['maths'] });
});

test('three cents are tolerated, and not a bit more', () => {
  expect(check(values({ total: '38.33' }))).toEqual({});
  expect(check(values({ total: '38.3301' }))).toEqual({ totals: ['maths'] });
  expect(check(values({ total: '38.2699' }))).toEqual({ totals: ['maths'] });
  const page = (total: string) => values({ lines: [line('3', '0.3333', '0', total)], subtotal: total, tax: '0', total });
  expect(check(page('1.0299'))).toEqual({}); // 0.9999 + 0.03
  expect(check(page('1.03'))).toEqual({ 'line 1': ['maths'] });
});

test('typing the value answers the question', () => {
  const after = applyEdit(state([doubt('date', { date: '2027-01-24' })]), values({ date: '2027-01-24' }), []);
  expect([after.flags, after.values.date]).toEqual([[], '2027-01-24']);
});

test('confirming answers the question and is remembered', () => {
  const after = applyEdit(state([doubt('line 2', { quantity: 9 })]), values(), ['line 2']);
  expect([after.flags, after.confirmed]).toEqual([[], ['line 2']]);
  const again = applyEdit(after, values({ supplier: 'Other' }), []);
  expect([again.flags, again.confirmed]).toEqual([[], ['line 2']]);
});

test('changing something else does not answer the question', () => {
  const after = applyEdit(state([doubt('line 2', { quantity: 9 }), doubt('date')]), values({ supplier: 'Other' }), []);
  expect(parts(after)).toEqual({ date: ['reads_differ'], 'line 2': ['reads_differ'] });
  expect(after.flags[1]?.other_values).toEqual({ quantity: 9 });
});

test('answering one of two doubts in a part leaves the other', () => {
  const before = state([doubt('totals', { tax: 8.3, shipping: 2 })], { tax: '8.3', total: '42.8' });
  expect(applyEdit(before, values(), []).flags.map((flag) => flag.other_values)).toEqual([{ shipping: 2 }]);
});

test('what only the second read could see stays on offer while other parts are answered', () => {
  const unread: FlagDTO = { part: 'date', reasons: ['unreadable'], other_values: { date: '2027-01-24' } };
  const before = { ...state([doubt('supplier'), unread]), values: values({ date: null }) };
  const after = applyEdit(before, values({ date: null, supplier: 'Other' }), []);
  expect(after.flags).toEqual([unread]);
  expect(applyEdit(after, values({ date: '2027-01-24', supplier: 'Other' }), []).flags).toEqual([]);
});

test('a typing mistake that breaks the maths is asked about', () => {
  const after = applyEdit(state([doubt('totals', { total: 38.8 })]), values({ total: '83.3' }), []);
  expect(parts(after)).toEqual({ totals: ['maths'] });
});

test('a lira total that lost its thousands', () => {
  const misread = state([maths('total_lbp')], { total_lbp: '3427.85' });
  const still = applyEdit(misread, values({ supplier: 'Other', total_lbp: '3427.85' }), []);
  expect(parts(still)).toEqual({ total_lbp: ['maths'] });
  expect(parts(applyEdit(misread, values({ total_lbp: '3427850' }), []))).toEqual({});
});

test('an invoice that is wrong on paper can be confirmed', () => {
  expect(applyEdit(state([maths('totals')]), values({ total: '40' }), ['totals']).flags).toEqual([]);
});

test('a confirmed part is checked again when it changes', () => {
  const confirmed = applyEdit(state(), values({ total: '40' }), ['totals']);
  const after = applyEdit(confirmed, values({ total: '41' }), []);
  expect([parts(after), after.confirmed]).toEqual([{ totals: ['maths'] }, []]);
});

test('removing a row forgets what was known about rows', () => {
  const before = { ...state([doubt('line 2', { quantity: 9 }), doubt('line list')]), confirmed: ['line 1'] };
  const after = applyEdit(before, values({ lines: [line()] }), []);
  expect([parts(after), after.confirmed]).toEqual([{ 'line list': ['maths'] }, []]);
});

test('values typed from nothing', () => {
  const empty = { values: emptyValues(), flags: [], confirmed: [] };
  expect(applyEdit(empty, values(), []).flags).toEqual([]);
  expect(Object.keys(parts(applyEdit(empty, values({ date: null, lines: [] }), []))).sort()).toEqual(['date', 'line list']);
});

test('only existing parts can be confirmed', () => {
  const wrong = () => applyEdit(state(), values(), ['line 2', 'line 3', 'everything']);
  expect(wrong).toThrow(expect.objectContaining({ code: 'invalid_change', details: ['everything', 'line 3'] }));
});

test('what an accounting entry needs', () => {
  expect(missingValues(values({ invoice_number: null, total_lbp: null }))).toEqual([]);
  expect(missingValues(values({ supplier: null, currency: null }))).toEqual(['supplier', 'currency']);
});
