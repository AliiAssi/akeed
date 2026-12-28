import { plain } from '@akeed/shared/text';
import { expect, test } from 'vitest';
import {
  parseReply, plainNumber, toCurrency, toDate, toNumber,
} from '../src/application/services/reading/parser.ts';
import { invoice } from './fakes.ts';

test.each([
  ['١٬٢٣٤٫٥٠', 1234.5],
  ['1,234.50', 1234.5],
  ['1.234,50', 1234.5],
  ['20 288,90', 20288.9],
  ['٨,٥٣٩,٠٥', 8539.05],
  ['5,216,000', 5216000],
  ['٥٬٢١٦٬٠٠٠ ل.ل.', 5216000],
  ['د.إ 1,234', 1234],
  ['$.50', 0.5],
  ['-0.02', -0.02],
  [5, 5],
  ['-', null],
  ['', null],
  [true, null],
  [Number.NaN, null],
  [null, null],
  [undefined, null],
])('number %s', (printed, value) => {
  expect(toNumber(printed)).toBe(value);
});

test.each([
  ['$', 'USD'],
  ['usd', 'USD'],
  ['ل.ل.', 'LBP'],
  ['L.L.', 'LBP'],
  ['\u200fد.إ\u200f', 'AED'],
  ['د.أ', 'JOD'],
  ['DH', null], // Emirates or Morocco
  ['DHS', null],
  ['£', null],
  ['constructor', null],
  ['', null],
  [null, null],
])('currency %s', (printed, code) => {
  expect(toCurrency(printed)).toBe(code);
});

test('a date that does not exist is unreadable', () => {
  expect(toDate('٢٠٢٧-٠١-١٤')).toBe('2027-01-14');
  expect(toDate('2028-02-29')).toBe('2028-02-29');
  for (const wrong of ['2027-13-40', '2027-02-29', '2027-04-31', '14/01/2027']) expect(toDate(wrong)).toBeNull();
});

test('the same name and number in different spelling', () => {
  expect(plain('شركة الأمل')).toBe(plain('شركه الامل'));
  expect(plainNumber('INV-٣٨٥٦٤')).toBe(plainNumber('38564-INV'));
  expect(plainNumber('A-B')).not.toBe(plainNumber('A-C'));
});

test('a reply with text around it', () => {
  const reply = parseReply(`Here you go:\n\`\`\`json\n${JSON.stringify(invoice())}\n\`\`\``);
  expect(reply?.total).toBe(38.3);
  expect(reply?.lines[1]?.description).toBe('صابون سائل');
});

test('Arabic digits outside quotes are still readable', () => {
  const reply = parseReply('{"lines": [{"quantity": ٣, "line_total": ٣٠٨٧}], "total": ٣٠٨٧}');
  expect([reply?.lines[0]?.quantity, reply?.total]).toEqual([3, 3087]);
});

test('no digit of a long invoice number is lost, with or without quotes', () => {
  for (const number of ['20270114000012345', '"20270114000012345"', '٢٠٢٧٠١١٤٠٠٠٠١٢٣٤٥']) {
    expect(parseReply(`{"invoice_number": ${number}, "lines": []}`)?.invoice_number).toBe('20270114000012345');
  }
});

test.each(['', 'sorry', '{', '[]', '}{', '{"lines": null}', '{"total": 3}'])('unusable reply %s', (text) => {
  expect(parseReply(text)).toBeNull();
});
