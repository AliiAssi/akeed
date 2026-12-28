import type { FlagReason, InvoiceValues } from './invoice.ts';

// The part of the yellow-mark rule that needs only one reading: is something missing, and do the
// numbers add up? ai/ uses it on what the model read, backend/ each time a person changes a value.

export const SINGLE_PARTS = ['supplier', 'invoice_number', 'date', 'currency', 'total_lbp'] as const;
export const TOTALS = ['subtotal', 'tax', 'shipping', 'rounding', 'total'] as const;
export const LINE_NUMBERS = ['quantity', 'unit_price', 'discount', 'line_total'] as const;

/** Sums may be this much off, because shops round. */
export const TOLERANCE = 0.03;

/** How to calculate with N. */
export interface Maths<N> {
  addsUp(values: N[], target: N): boolean;
  lineFits(quantity: N, unitPrice: N, discount: N, lineTotal: N): boolean;
  /** Is the lira total at least 1000 times the other one? Also true if one of them is 0. */
  liraFits(total: N, lira: N): boolean;
}

/** Part -> reasons, for example { totals: ['maths'] }. */
export type Marks = Map<string, Set<FlagReason>>;

export function addMark(marks: Marks, part: string, reason: FlagReason): void {
  marks.set(part, (marks.get(part) ?? new Set()).add(reason));
}

/** Every part that can be yellow, in the order it is read on the page. */
export function allParts(values: InvoiceValues<unknown>): string[] {
  const lines = values.lines.map((_, i) => `line ${i + 1}`);
  return ['supplier', 'invoice_number', 'date', 'currency', 'line list', ...lines, 'totals', 'total_lbp'];
}

export function known<N>(values: (N | null)[]): values is N[] {
  return !values.includes(null);
}

/** What is missing or does not add up. */
export function findProblems<N>(values: InvoiceValues<N>, maths: Maths<N>): Marks {
  const marks: Marks = new Map();
  for (const part of SINGLE_PARTS) if (values[part] === null) addMark(marks, part, 'unreadable');

  // A lira total beside dollars is thousands of times bigger. If it is not, both reads may have
  // taken a thousands mark for a decimal point: ١٤٬٩٠١٬٧٥٠ became 14901.75.
  const { currency, total, total_lbp } = values;
  if (['USD', 'EUR', 'GBP'].includes(currency ?? '') && total !== null && total_lbp !== null) {
    if (!maths.liraFits(total, total_lbp)) addMark(marks, 'total_lbp', 'maths');
  }

  const totals = TOTALS.map((key) => values[key]);
  if (!known(totals)) addMark(marks, 'totals', 'unreadable');
  else if (!maths.addsUp(totals.slice(0, -1), totals.at(-1) as N)) addMark(marks, 'totals', 'maths');

  const lineTotals = values.lines.map((line) => line.line_total);
  const listAddsUp =
    lineTotals.length > 0 &&
    known(lineTotals) &&
    values.subtotal !== null &&
    maths.addsUp(lineTotals, values.subtotal);
  if (!listAddsUp) addMark(marks, 'line list', 'maths');

  values.lines.forEach((line, i) => {
    const { quantity, unit_price, discount, line_total } = line;
    if (quantity === null || unit_price === null || discount === null || line_total === null) {
      addMark(marks, `line ${i + 1}`, 'unreadable');
    } else if (!maths.lineFits(quantity, unit_price, discount, line_total)) {
      addMark(marks, `line ${i + 1}`, 'maths');
    }
  });
  return marks;
}
