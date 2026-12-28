import { readFileSync } from 'node:fs';
import { plain } from '@akeed/shared/text';
import { expect, test } from 'vitest';
import type { InvoiceDTO } from '../src/application/dtos/invoice-dto.ts';
import { findFlags, findOtherValues } from '../src/application/services/reading/flag-rule.ts';
import {
  parseReply, plainNumber, toCurrency, toDate, toNumber, toText,
} from '../src/application/services/reading/parser.ts';

// The answers of the Python version we shipped first, for invented invoices. The evaluation was
// made with those rules, so the same reply must always give the same marks.
// A bigger set can be checked with OLD_RULES=/path/to/file.json
interface Case {
  a: string;
  b: string;
  first: InvoiceDTO | null;
  second: InvoiceDTO | null;
  flags: unknown;
  other_values: unknown;
}
const file = process.env.OLD_RULES ?? new URL('./fixtures/old-rules.json', import.meta.url);
const old = JSON.parse(readFileSync(file, 'utf8')) as {
  readings: Case[];
  numbers: [unknown, number | null][];
  texts: [unknown, string | null, string, string][];
  dates: [unknown, string | null][];
  currencies: [unknown, string | null][];
};

test('single values are read the same', () => {
  expect(old.numbers.map(([x]) => [x, toNumber(x)])).toStrictEqual(old.numbers);
  expect(old.dates.map(([x]) => [x, toDate(x)])).toStrictEqual(old.dates);
  expect(old.currencies.map(([x]) => [x, toCurrency(x)])).toStrictEqual(old.currencies);
  expect(
    old.texts.map(([x]) => [x, toText(x), plain(toText(x)), plainNumber(toText(x))]),
  ).toStrictEqual(old.texts);
});

test('replies give the same invoice and the same yellow marks', () => {
  for (const { a, b, first, second, flags, other_values } of old.readings) {
    const [x, y] = [parseReply(a), parseReply(b)];
    expect([x, y], a).toEqual([first, second]);
    if (x && y) {
      expect(findFlags(x, y), `${a}\n${b}`).toEqual(flags);
      expect(findOtherValues(x, y), `${a}\n${b}`).toEqual(other_values);
    }
  }
});
