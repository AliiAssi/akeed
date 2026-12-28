import { expect, test } from 'vitest';
import { Container } from '../src/container.ts';
import { fromUnits, moneyFromNumber, parseMoney, toUnits } from '../src/money.ts';
import { photoType } from '../src/photo.ts';
import { readSettings } from '../src/settings.ts';
import { plain, westernDigits } from '../src/text.ts';

test.each([
  ['38.30', '38.3'],
  ['0038.3', '38.3'],
  [38.3, '38.3'],
  ['.5', '0.5'],
  ['5.', '5'],
  ['+1', '1'],
  ['-0.0', '0'],
  ['-0.05', '-0.05'],
  ['٣٨', '38'],
  ['12345678901234.5678', '12345678901234.5678'],
])('a person types %s', (typed, money) => {
  expect(parseMoney(typed)).toBe(money);
});

test.each(['', '-', '.', 'abc', 'NaN', 'Infinity', '1e30', 1e30, '1.23456', '1,234', '1 2', '123456789012345'])(
  'a person types %s, which is no amount',
  (typed) => {
    expect(parseMoney(typed)).toBeNull();
  },
);

test.each([
  [38.3, '38.3'],
  [123456789012.25, '123456789012.25'],
  [1.5004, '1.5004'],
  [1.50045, '1.5005'],
  [-1.99995, '-2'],
  [0.00004, '0'],
  [1e-9, '0'],
  [-0.00005, '-0.0001'],
  [1e21, null],
  [Number.NaN, null],
])('the AI reads %s', (read, money) => {
  expect(moneyFromNumber(read)).toBe(money);
});

test('money is calculated exactly', () => {
  expect(fromUnits(toUnits('0.1') + toUnits('0.2'))).toBe('0.3');
  expect(fromUnits(toUnits('-0.05') - toUnits('100'))).toBe('-100.05');
  for (const same of ['0', '100', '-0.0001', '12345678901234.5678']) expect(fromUnits(toUnits(same))).toBe(same);
});

test('the type of a photo comes from its content', () => {
  expect(photoType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
  expect(photoType(Buffer.from('\x89PNG\r\n\x1a\n...', 'latin1'))).toBe('image/png');
  for (const other of ['', '%PDF-1.7', 'photo.png']) expect(photoType(Buffer.from(other))).toBeNull();
});

test('settings', () => {
  const defaults = { NAME: 'akeed', SECONDS: 5, LIMIT: 0 };
  expect(readSettings(defaults, {})).toEqual(defaults);
  expect(readSettings(defaults, { NAME: ' ', SECONDS: ' 7 ' })).toEqual({ NAME: '', SECONDS: 7, LIMIT: 0 });
  for (const wrong of ['soon', '', '-1']) expect(() => readSettings(defaults, { SECONDS: wrong })).toThrow('SECONDS');
});

test('text without what does not matter', () => {
  expect(westernDigits('INV-٠٤١٧ ۵')).toBe('INV-0417 5');
  expect(plain('شَرِكة  الأمـل.')).toBe(plain('شركه الامل'));
  expect([plain(null), plain('A & B')]).toEqual(['', 'ab']);
});

test('the container makes a thing once, and only when it is needed', () => {
  let made = 0;
  const container = new Container<{ a: number; b: number; c: number }>()
    .singleton('a', () => ++made)
    .singleton('b', (c) => c.resolve('a') + 10)
    .bind('c', (c) => c.resolve('c'));
  expect(made).toBe(0);
  expect([container.resolve('b'), container.resolve('b'), container.resolve('a')]).toEqual([11, 11, 1]);
  expect(() => container.resolve('c')).toThrow('Circular');
  expect(() => new Container<{ a: number }>().resolve('a')).toThrow('No binding');
});
