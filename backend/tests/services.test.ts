import type { Reading, ReadingAnswer } from '@akeed/shared/reading';
import { createLogger } from '@akeed/shared/logging';
import { expect, test, vi } from 'vitest';
import type { InvoiceDTO, ValuesDTO } from '../src/application/dtos/invoice-dto.ts';
import { AIGateway } from '../src/application/services/ai-gateway.ts';
import { toRow, totalsByCurrency } from '../src/application/services/export-service.ts';
import { emptyValues, nameKey, numberKey, parseReading } from '../src/application/services/invoices/values.ts';
import { PasswordHasher } from '../src/application/services/password-hasher.ts';
import { loadConfig } from '../src/core/config.ts';
import { reading } from './helpers.ts';

const PHOTO = new Uint8Array([1, 2, 3]);
const READING: Reading = {
  invoice: reading({ supplier: 'النور', lines: [], tax: null }),
  flags: { date: ['reads_differ'], 'line list': ['maths'] },
  other_values: { date: { date: '2027-01-24' } },
  model: 'fake', seconds: 1, tokens: 10,
};

function gateway(answer: () => Promise<ReadingAnswer>) {
  const read = vi.fn(answer);
  const sink = vi.fn();
  return { ai: new AIGateway({ read }, createLogger(sink)), read, sink };
}

test('a reading arrives with its flags', async () => {
  const { ai, read, sink } = gateway(async () => ({ ok: true, reading: READING, warnings: [{ message: 'slow' }] }));
  const { values, flags, model, raw } = await ai.readInvoice(PHOTO, 40);
  expect([values.supplier, values.total, values.tax, model, raw]).toEqual(['النور', '38.3', null, 'fake', READING]);
  expect(flags).toEqual([
    { part: 'date', reasons: ['reads_differ'], other_values: { date: '2027-01-24' } },
    { part: 'line list', reasons: ['maths'], other_values: {} },
  ]);
  expect(read).toHaveBeenCalledWith(PHOTO, 40);
  expect(sink.mock.calls.map(([level, message]) => [level, message])).toEqual([['warn', 'slow']]);
});

test('every failure has a reason', async () => {
  const never = () => new Promise<ReadingAnswer>(() => {});
  const refuse = (code: 'daily_limit' | 'bad_file') => async (): Promise<ReadingAnswer> => ({ ok: false, code, message: '', warnings: [] });
  const cases = [
    [refuse('daily_limit'), 'daily_limit'],
    [refuse('bad_file'), 'bad_file'],
    [async () => { throw new Error('no such service'); }, 'ai_unavailable'],
    [never, 'timeout'],
  ] as const;
  for (const [answer, reason] of cases) {
    await expect(gateway(answer).ai.readInvoice(PHOTO, 0.02)).rejects.toMatchObject({ reason, code: 'reading_failed' });
  }
});

test('amounts are kept as they are written', () => {
  const invoice = reading({ total: 99999999999999, rounding: -0.05, tax: 0.1 + 0.2 });
  expect(parseReading({ ...READING, invoice }).values).toMatchObject({ total: '99999999999999', rounding: '-0.05', tax: '0.3' });
});

test('what makes two invoices look the same', () => {
  expect(['INV-٠٤١٧', '417', '0417', '۴۱۷'].map(numberKey)).toEqual(['417', '417', '417', '417']);
  expect(['', 'A', '000', null].map(numberKey)).toEqual([null, null, null, null]);
  expect(nameKey('شركة  الأمل')).toBe(nameKey('شركه الامل'));
  expect([nameKey(null), nameKey(' - ')]).toEqual([null, null]);
});

const approved = (changes: Partial<ValuesDTO>) => {
  const values = { ...emptyValues(), date: '2027-01-14', subtotal: '34.5', tax: '3.8', shipping: '0', rounding: '0', ...changes };
  return toRow({ id: 7, values, approved_by: 'Rana' } as InvoiceDTO);
};

test('one row per invoice and a total per currency', () => {
  const rows = [
    approved({ currency: 'USD', invoice_number: '0007', shipping: '2', rounding: '-0.05', total: '40.25', total_lbp: '3602375' }),
    approved({ currency: 'LBP', total: '5216000', shipping: null }),
    approved({ currency: 'USD', total: '0.1', total_lbp: '0' }),
  ];
  expect(rows[0]).toEqual({
    id: 7, date: '2027-01-14', supplier: null, invoice_number: '0007', currency: 'USD', subtotal: '34.5', tax: '3.8',
    shipping_and_rounding: '1.95', total: '40.25', total_lbp: '3602375', checked_by: 'Rana',
  });
  expect(rows.map((row) => row.total_lbp)).toEqual(['3602375', '5216000', null]);
  expect(totalsByCurrency(rows)).toEqual([
    { currency: 'LBP', subtotal: '34.5', tax: '3.8', shipping_and_rounding: '0', total: '5216000', total_lbp: '5216000' },
    { currency: 'USD', subtotal: '69', tax: '7.6', shipping_and_rounding: '1.95', total: '40.35', total_lbp: '3602375' },
  ]);
  expect(totalsByCurrency([])).toEqual([]);
});

test('passwords', async () => {
  const hasher = new PasswordHasher('pepper', 10);
  const [one, two] = [await hasher.hash('كلمة السر'), await hasher.hash('كلمة السر')];
  expect(one).not.toBe(two);
  expect(await hasher.verify('كلمة السر', one)).toBe(true);
  for (const wrong of ['كلمة السر ', '', 'x']) expect(await hasher.verify(wrong, one)).toBe(false);
  for (const stored of [null, '', 'x$y', '$2b$12$abc']) expect(await hasher.verify('', stored)).toBe(false);
  expect(await new PasswordHasher('other', 10).verify('كلمة السر', one)).toBe(false); // needs our secret too
  expect(await new PasswordHasher('pepper', 99).verify('كلمة السر', one)).toBe(true); // rounds were raised
});

test('settings that cannot work stop everything', () => {
  const good = { JWT_SECRET: 'x'.repeat(32), PASSWORD_PEPPER: 'y'.repeat(32) };
  expect(loadConfig({ ...good, MAX_UPLOAD_KB: '500' })).toMatchObject({ MAX_UPLOAD_KB: 500, PASSWORD_ROUNDS: 25_000 });
  for (const bad of [{ JWT_SECRET: 'short' }, { PASSWORD_PEPPER: '' }, { GUEST_READS_PER_DAY: 'many' }]) {
    expect(() => loadConfig({ ...good, ...bad })).toThrow('Wrong setting');
  }
});
