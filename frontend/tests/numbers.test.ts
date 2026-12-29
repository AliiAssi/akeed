import { expect, test } from 'vitest';
import { arabicDigits, clean, formatNumber, plural, plus, same, times } from '../app/ui/core';

test('sums are exact, not JavaScript numbers', () => {
  expect(times('6', '4.25')).toBe('25.5');
  expect(times('3', '0.1')).toBe('0.3');
  expect(plus(['0.1', '0.2'])).toBe('0.3');
  expect(plus(['340.2', '82.03'])).toBe('422.23');
  expect(same('27', '27.00')).toBe(true);
  expect(same(times('9', '4.5'), '27')).toBe(false);
});

test('amounts are written the same way in both languages', () => {
  expect(formatNumber('16.5')).toBe('16.50');
  expect(formatNumber('14901750', 0)).toBe('14,901,750');
  expect(formatNumber('99999999999999.99')).toBe('99,999,999,999,999.99');
  expect(formatNumber('not a number')).toBe('–');
});

test('people may type both kinds of digits', () => {
  expect(clean('١٬٢٣٤٫٥٠')).toBe('1234.50');
  expect(clean('1,234.50')).toBe('1234.50');
  expect(arabicDigits('27.50')).toBe('٢٧٫٥٠');
  expect(['16,5', '16,50', '١٦,٥٠', '1,250,000', '14,901', '14.901.750', '0,0333'].map(clean)).toEqual(['16.5', '16.50', '16.50', '1250000', '14901', '14901750', '0.0333']);
});

test('Arabic plurals', () => {
  const forms = { en: ['# line', '# lines'] as [string, string], ar: { one: 'سطر واحد', two: 'سطران', few: '# أسطر', other: '# سطراً' } };
  expect([1, 2, 5, 42].map((n) => plural('ar', n, forms))).toEqual(['سطر واحد', 'سطران', '5 أسطر', '42 سطراً']);
  expect([1, 5].map((n) => plural('en', n, forms))).toEqual(['1 line', '5 lines']);
});
