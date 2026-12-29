import type { FlagReason, InvoiceValues, OtherValues } from './invoice.ts';
import { type Money, ONE, toUnits } from './money.ts';
import {
  LINE_NUMBERS, type Maths, SINGLE_PARTS, TOLERANCE, TOTALS, allParts, findProblems,
} from './rules.ts';

// What happens when a person answers a question. backend/ uses it for the invoices of a shop, and the
// website for a guest, whose invoice is never stored.

/** One yellow part: "date", "totals", "line 2", "line list"... */
export interface Flag {
  part: string;
  reasons: FlagReason[];
  /** What the second read saw, to offer as a choice. */
  other_values: OtherValues;
}

/** The part of an invoice that changes when a person works on it. */
export interface InvoiceState {
  values: InvoiceValues<Money>;
  flags: Flag[];
  /** Parts where a person said "yes, this is what the page says". */
  confirmed: string[];
}

const REQUIRED = ['supplier', 'date', 'currency', 'total'] as const;

const TOLERATED = BigInt(Math.round(TOLERANCE * Number(ONE)));
const abs = (value: bigint) => (value < 0n ? -value : value);

/** The maths of the yellow-mark rule, without losing a digit. */
export const exact: Maths<Money> = {
  addsUp: (values, target) => abs(values.reduce((sum, x) => sum + toUnits(x), -toUnits(target))) <= TOLERATED,
  lineFits: (quantity, unitPrice, discount, total) =>
    abs(toUnits(quantity) * toUnits(unitPrice) - (toUnits(discount) + toUnits(total)) * ONE) <= TOLERATED * ONE,
  liraFits: (total, lira) => {
    const [a, b] = [abs(toUnits(total)), abs(toUnits(lira))];
    return a === 0n || b === 0n || b >= 1000n * a;
  },
};

/** What a person changed, by part: { "line 2" -> { "quantity" } }. */
function changedValues(old: InvoiceValues<Money>, now: InvoiceValues<Money>): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const compare = <K extends string>(part: string, keys: readonly K[], x: Record<K, unknown>, y: Record<K, unknown>) => {
    const changed = keys.filter((key) => x[key] !== y[key]);
    if (changed.length > 0) found.set(part, new Set(changed));
  };
  for (const part of SINGLE_PARTS) compare(part, [part], old, now);
  compare('totals', TOTALS, old, now);
  if (old.lines.length === now.lines.length) {
    old.lines.forEach((line, i) => compare(`line ${i + 1}`, LINE_NUMBERS, line, now.lines[i] ?? line));
  } else {
    // The rows moved, so nothing known about "line 2" still applies.
    found.set('line list', new Set(['lines']));
    old.lines.forEach((_, i) => found.set(`line ${i + 1}`, new Set(LINE_NUMBERS)));
  }
  return found;
}

/** What the second read saw and nobody has answered yet, or null if nothing is open. */
function stillInDoubt(flag: Flag | undefined, changed: Set<string> | undefined): OtherValues | null {
  if (!flag?.reasons.includes('reads_differ')) return null;
  if (!changed) return flag.other_values;
  const left = Object.entries(flag.other_values).filter(([key]) => !changed.has(key));
  return left.length > 0 ? Object.fromEntries(left) : null;
}

/**
 * The invoice after a person changed values or said "this is right" about some parts.
 *
 * Typing a value answers the question about it. It is still checked: if the new numbers do not add
 * up, the part is yellow until the numbers fit or the person confirms that the page says so.
 */
export function applyEdit(state: InvoiceState, values: InvoiceValues<Money>, confirm: string[]): InvoiceState {
  const parts = allParts(values);
  const changed = changedValues(state.values, values);
  const confirmed = new Set([...state.confirmed.filter((part) => !changed.has(part)), ...confirm]);
  const problems = findProblems(values, exact);

  const flags: Flag[] = [];
  for (const part of parts) {
    if (confirmed.has(part)) continue;
    const reasons = new Set(problems.get(part));
    const before = state.flags.find((flag) => flag.part === part);
    const doubt = stillInDoubt(before, changed.get(part));
    if (doubt) reasons.add('reads_differ');
    // Only the second read saw a value here: it stays on offer until this part is answered.
    const offer = doubt ?? (changed.has(part) ? {} : before?.other_values ?? {});
    if (reasons.size > 0) flags.push({ part, reasons: [...reasons].sort(), other_values: offer });
  }
  return { values, flags, confirmed: parts.filter((part) => confirmed.has(part)) };
}

/** What an accounting entry cannot do without. */
export function missingValues(values: InvoiceValues<Money>): string[] {
  return REQUIRED.filter((key) => values[key] === null);
}
