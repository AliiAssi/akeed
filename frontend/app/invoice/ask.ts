import { applyEdit, exact, type Flag, type InvoiceState } from '@akeed/shared/checks';
import type { InvoiceValues, Line } from '@akeed/shared/invoice';
import { ONE, fromUnits, moneyFromNumber, toUnits, type Money } from '@akeed/shared/money';
import { TOTALS, known } from '@akeed/shared/rules';

// Which question comes next, and what an answer changes. No text and no drawing here.

export type Values = InvoiceValues<Money>;
/** The invoice, and the numbers of the first reading that the person kept: ["line 2/quantity"]. */
export interface Work { state: InvoiceState; kept: string[]; /** The parts that this last answer said yes to, for the API. */ said?: string[] }
export interface Question {
  /**
   * choose: the two readings saw something else
   * type:   nobody could read it
   * fits:   it was read, but the numbers do not fit
   * right:  the readings differ, and we do not know how
   */
  kind: 'choose' | 'type' | 'fits' | 'right';
  part: string;
  /** For `choose`: which number of the part, and what the readings saw. */
  key?: string;
  values?: string[];
}

export const lineOf = (part: string) => (/^line \d+$/.test(part) ? Number(part.slice(5)) - 1 : -1);

/** One value of a part: ("line 2", "quantity") or ("totals", "tax"). */
export function valueOf(values: Values, part: string, key: string): string | null {
  const from: object = values.lines[lineOf(part)] ?? values;
  return (from as Record<string, string | null>)[key] ?? null;
}
export function withValue(values: Values, part: string, key: string, value: string | null): Values {
  const line = lineOf(part);
  if (line < 0) return { ...values, [key]: value };
  return { ...values, lines: values.lines.map((l, i) => (i === line ? { ...l, [key]: value } : l)) };
}

const isKept = (work: Work, part: string, key: string) => work.kept.includes(`${part}/${key}`);
const onlyDiffers = (flag: Flag) => flag.reasons.join() === 'reads_differ';
const lineListDiffers = (flags: Flag[]) => flags.some((f) => f.part === 'line list' && f.reasons.includes('reads_differ'));

/** The parts in the order of the paper. The sum of the lines comes last: the answers before it often solve it. */
export function openParts({ flags }: InvoiceState): Flag[] {
  if (lineListDiffers(flags)) return flags;
  const isList = (flag: Flag) => flag.part === 'line list';
  return [...flags.filter((flag) => !isList(flag)), ...flags.filter(isList)];
}

/** Another number of lines puts every line in doubt. One look at the whole list answers all of them. */
const withTheList = (flags: Flag[]) => (lineListDiffers(flags) ? flags.filter((f) => lineOf(f.part) >= 0 && onlyDiffers(f) && !Object.keys(f.other_values).length) : []);

/** A part can have two questions: the quantity and the price of the same line. */
export const questionsLeft = (work: Work) => work.state.flags.filter((flag) => !withTheList(work.state.flags).includes(flag)).reduce((n, { part, other_values }) => n + Math.max(1, Object.keys(other_values).filter((key) => !isKept(work, part, key)).length), 0);

export function nextQuestion(work: Work): Question | null {
  const flag = openParts(work.state)[0];
  if (!flag) return null;
  const { part, reasons, other_values } = flag;
  const key = Object.keys(other_values).find((k) => !isKept(work, part, k));
  if (key) {
    const second = other_values[key]!, first = valueOf(work.state.values, part, key);
    const other = typeof second === 'number' ? moneyFromNumber(second) : second;
    return { kind: 'choose', part, key, values: [...new Set([first, other])].filter((v) => v !== null) };
  }
  if (reasons.includes('unreadable')) return { kind: 'type', part };
  return { kind: reasons.includes('maths') ? 'fits' : 'right', part };
}

/** The person picked or typed one value. */
export function choose(work: Work, part: string, key: string, value: string): Work {
  const { state, kept } = work;
  if (value !== valueOf(state.values, part, key)) return { kept, state: applyEdit(state, withValue(state.values, part, key, value), []) };
  // Both answers of a part must be known before "yes, the paper says so" can be true for all of it
  const now: Work = { state, kept: [...kept, `${part}/${key}`] };
  const flag = state.flags.find((f) => f.part === part)!;
  const answered = onlyDiffers(flag) && Object.keys(flag.other_values).every((k) => isKept(now, part, k));
  return answered ? confirm(now, part) : now;
}

/** "Yes, this is what the paper says." */
export function confirm({ state, kept }: Work, part: string): Work {
  const said = [part, ...(part === 'line list' ? withTheList(state.flags) : []).map((f) => f.part)];
  return { kept, said, state: applyEdit(state, state.values, said) };
}

/** The person typed values in a form. `sure`: parts that are now known to be empty on the paper. */
export function save({ state, kept }: Work, values: Values, sure: string[] = []): Work {
  const moved = values.lines.length !== state.values.lines.length;
  return { kept: moved ? kept.filter((k) => !k.startsWith('line ')) : kept, said: sure, state: applyEdit(state, values, sure) };
}

/** What to tell the API after an answer. null: nothing changed there. */
export function toSend(before: Values, { state: { values }, said = [] }: Work): (Partial<Values> & { confirm: string[] }) | null {
  const changed = Object.entries(values).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof Values]));
  return changed.length || said.length ? { ...Object.fromEntries(changed), confirm: said } : null;
}

// ---------------------------------------------------------------- sums, to show them live

const money = (units: bigint) => fromUnits(units);
/** ١٤٬٩٠١٬٧٥٠ is often read as 14901.75. Then this is 14901750, if that is possible next to the total. */
export function lostThousands({ total, total_lbp }: Values): Money | null {
  if (total === null || total_lbp === null) return null;
  const units = toUnits(total_lbp) * 1000n;
  return units % ONE === 0n && exact.liraFits(total, money(units)) ? money(units) : null;
}
/** 6 × 4.25 - 0 = 25.5, rounded to 4 decimals like all amounts. null if a number is missing. */
export function lineMakes({ quantity, unit_price, discount }: Line<Money>): Money | null {
  if (quantity === null || unit_price === null || discount === null) return null;
  const long = toUnits(quantity) * toUnits(unit_price), half = long < 0n ? -5_000n : 5_000n;
  return money((long + half) / 10_000n - toUnits(discount));
}
export const lineFits = (l: Line<Money>) => known([l.quantity, l.unit_price, l.discount, l.line_total]) && exact.lineFits(l.quantity!, l.unit_price!, l.discount!, l.line_total!);

export function sum(list: (Money | null)[]): Money | null {
  return known(list) ? money(list.reduce((all, x) => all + toUnits(x), 0n)) : null;
}
export const totalsMake = (values: Values) => sum(TOTALS.slice(0, -1).map((key) => values[key]));
export const linesMake = (values: Values) => sum(values.lines.map((l) => l.line_total));
export const totalsFit = (values: Values) => { const makes = totalsMake(values); return makes !== null && values.total !== null && exact.addsUp([makes], values.total); };

/** The one answer that makes the numbers fit. None if two of them do, or the question is about a word. */
export function fitting({ part, key, values: seen }: Question, values: Values): string | undefined {
  const fits = (seen ?? []).filter((value) => {
    const next = withValue(values, part, key!, value), row = next.lines[lineOf(part)];
    return row ? lineFits(row) : part === 'totals' && totalsFit(next);
  });
  return fits.length === 1 ? fits[0] : undefined;
}
