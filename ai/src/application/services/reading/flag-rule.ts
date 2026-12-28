import type { FlagReason, OtherValues } from '@akeed/shared/invoice';
import {
  LINE_NUMBERS, SINGLE_PARTS, TOLERANCE, TOTALS, type Maths, addMark, allParts, findProblems,
} from '@akeed/shared/rules';
import { plain } from '@akeed/shared/text';
import type { InvoiceDTO } from '../../dtos/invoice-dto.ts';
import { plainNumber } from './parser.ts';

type Value = number | string | null;

/** Is it the same value? Something unreadable is never the same as anything. */
export function same(part: string, a: Value, b: Value): boolean {
  if (a === null || b === null) return false;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.005;
  if (part === 'supplier') return plain(String(a)) === plain(String(b));
  if (part === 'invoice_number') return plainNumber(String(a)) === plainNumber(String(b));
  return a === b;
}

/** Adds without losing the small rest that each step rounds away. */
function sum(values: number[]): number {
  let total = 0;
  let rest = 0;
  for (const value of values) {
    const next = total + value;
    rest += Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total;
    total = next;
  }
  return total + rest;
}

const addsUp = (values: number[], target: number) => Math.abs(sum(values) - target) <= TOLERANCE;

const maths: Maths<number> = {
  addsUp,
  lineFits: (quantity, unitPrice, discount, total) => addsUp([quantity * unitPrice, -discount], total),
  liraFits: (total, lira) => !total || !lira || Math.abs(lira) >= 1000 * Math.abs(total),
};

/**
 * What Akeed asks about. `a` is the answer and `b` only a check of it.
 *
 * Item names are not compared: small spelling differences would add questions about something that
 * is not a number.
 */
export function findFlags(a: InvoiceDTO, b: InvoiceDTO): Record<string, FlagReason[]> {
  const marks = findProblems(a, maths);

  for (const part of SINGLE_PARTS) {
    if (a[part] !== null && !same(part, a[part], b[part])) addMark(marks, part, 'reads_differ');
  }
  if (TOTALS.some((key) => !same(key, a[key], b[key]))) addMark(marks, 'totals', 'reads_differ');
  if (a.lines.length !== b.lines.length) addMark(marks, 'line list', 'reads_differ');
  a.lines.forEach((line, i) => {
    const other = b.lines[i];
    if (!other || LINE_NUMBERS.some((key) => !same(key, line[key], other[key]))) {
      addMark(marks, `line ${i + 1}`, 'reads_differ');
    }
  });

  const flags: Record<string, FlagReason[]> = {};
  for (const part of allParts(a)) {
    const reasons = marks.get(part);
    if (reasons) flags[part] = [...reasons].sort();
  }
  return flags;
}

/** Where the second read saw something else, what it saw. */
export function findOtherValues(a: InvoiceDTO, b: InvoiceDTO): Record<string, OtherValues> {
  const found: Record<string, OtherValues> = {};
  const compare = <K extends string>(
    part: string, keys: readonly K[], x: Record<K, Value>, y: Record<K, Value>,
  ) => {
    for (const key of keys) {
      const other = y[key];
      if (other !== null && !same(key, x[key], other)) found[part] = { ...found[part], [key]: other };
    }
  };
  for (const part of SINGLE_PARTS) compare(part, [part], a, b);
  compare('totals', TOTALS, a, b);
  if (a.lines.length === b.lines.length) {
    a.lines.forEach((line, i) => {
      const other = b.lines[i];
      if (other) compare(`line ${i + 1}`, LINE_NUMBERS, line, other);
    });
  }
  return found;
}
