import type { OtherValues } from '@akeed/shared/invoice';
import { type Money, ONE, toUnits } from '@akeed/shared/money';
import {
  LINE_NUMBERS, type Maths, SINGLE_PARTS, TOLERANCE, TOTALS, allParts, findProblems,
} from '@akeed/shared/rules';
import { InvalidChangeError } from '../../../core/exceptions.ts';
import type { FlagDTO, InvoiceStateDTO, ValuesDTO } from '../../dtos/invoice-dto.ts';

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
function changedValues(old: ValuesDTO, now: ValuesDTO): Map<string, Set<string>> {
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
function stillInDoubt(flag: FlagDTO | undefined, changed: Set<string> | undefined): OtherValues | null {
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
export function applyEdit(state: InvoiceStateDTO, values: ValuesDTO, confirm: string[]): InvoiceStateDTO {
  const parts = allParts(values);
  const unknown = [...new Set(confirm)].filter((part) => !parts.includes(part)).sort();
  if (unknown.length > 0) throw new InvalidChangeError('This invoice has no such part', unknown);

  const changed = changedValues(state.values, values);
  const confirmed = new Set([...state.confirmed.filter((part) => !changed.has(part)), ...confirm]);
  const problems = findProblems(values, exact);

  const flags: FlagDTO[] = [];
  for (const part of parts) {
    if (confirmed.has(part)) continue;
    const reasons = new Set(problems.get(part));
    const doubt = stillInDoubt(state.flags.find((flag) => flag.part === part), changed.get(part));
    if (doubt) reasons.add('reads_differ');
    if (reasons.size > 0) flags.push({ part, reasons: [...reasons].sort(), other_values: doubt ?? {} });
  }
  return { values, flags, confirmed: parts.filter((part) => confirmed.has(part)) };
}

/** What an accounting entry cannot do without. */
export function missingValues(values: ValuesDTO): string[] {
  return REQUIRED.filter((key) => values[key] === null);
}
