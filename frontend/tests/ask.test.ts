import type { Flag } from '@akeed/shared/checks';
import { expect, test } from 'vitest';
import { choose, confirm, fitting, lostThousands, nextQuestion, questionsLeft, save, type Values, type Work } from '../app/invoice/ask';

const VALUES: Values = {
  supplier: 'Cedar Lane', invoice_number: '0417', date: '2026-12-03', currency: 'USD', total_lbp: '0',
  lines: [
    { description: 'Oil', quantity: '6', unit_price: '4.25', discount: '0', line_total: '25.5' },
    { description: 'Rice', quantity: '4', unit_price: '8', discount: '0', line_total: '32' },
  ],
  subtotal: '57.5', tax: '6.33', shipping: '0', rounding: '0', total: '63.83',
};
const flag = (part: string, reason: Flag['reasons'][number], other_values: Flag['other_values'] = {}): Flag => ({ part, reasons: [reason], other_values });
const work = (flags: Flag[], values: Partial<Values> = {}): Work => ({ kept: [], state: { values: { ...VALUES, ...values }, flags, confirmed: [] } });

test('two readings that differ become a choice, and the one that fits is known', () => {
  const start = work([flag('line 1', 'reads_differ', { quantity: 9 })]), q = nextQuestion(start)!;
  expect(q).toEqual({ kind: 'choose', part: 'line 1', key: 'quantity', values: ['6', '9'] });
  expect(fitting(q, VALUES)).toBe('6');
  expect(nextQuestion(choose(start, 'line 1', 'quantity', '6'))).toBeNull();
  // a wrong answer is asked about again, because now the numbers do not fit
  expect(nextQuestion(choose(start, 'line 1', 'quantity', '9'))).toMatchObject({ kind: 'fits', part: 'line 1' });
});

test('keeping one number of a line does not answer for the others', () => {
  const start = work([flag('line 1', 'reads_differ', { quantity: 9, unit_price: 4.2 })]);
  expect(questionsLeft(start)).toBe(2);
  const next = choose(start, 'line 1', 'quantity', '6');
  expect(nextQuestion(next)).toMatchObject({ key: 'unit_price', values: ['4.25', '4.2'] });
  expect(nextQuestion(choose(next, 'line 1', 'unit_price', '4.25'))).toBeNull();
});

test('a mistake on the paper is kept if the person says so', () => {
  const start = work([flag('line 2', 'maths')], { lines: [VALUES.lines[0]!, { ...VALUES.lines[1]!, line_total: '34' }], subtotal: '59.5', total: '65.83' });
  const end = confirm(start, 'line 2');
  expect(nextQuestion(end)).toBeNull();
  expect(end.state.values.lines[1]!.line_total).toBe('34');
});

test('one look at the list answers for all lines when their number differed', () => {
  const start = work([flag('line list', 'reads_differ'), flag('line 1', 'reads_differ'), flag('line 2', 'reads_differ')]);
  expect(questionsLeft(start)).toBe(1);
  expect(nextQuestion(start)).toEqual({ kind: 'right', part: 'line list' });
  expect(nextQuestion(confirm(start, 'line list'))).toBeNull();
});

test('the sum of the lines is asked last, because the other answers often solve it', () => {
  const start = work([flag('line list', 'maths'), flag('line 2', 'unreadable', { line_total: 32 })], { lines: [VALUES.lines[0]!, { ...VALUES.lines[1]!, line_total: null }] });
  expect(nextQuestion(start)).toEqual({ kind: 'choose', part: 'line 2', key: 'line_total', values: ['32'] });
  expect(nextQuestion(choose(start, 'line 2', 'line_total', '32'))).toBeNull();
});

test('nobody could read it: the person types, or says that there is none', () => {
  const start = work([flag('invoice_number', 'unreadable'), flag('supplier', 'unreadable')], { invoice_number: null, supplier: null });
  expect(nextQuestion(start)).toEqual({ kind: 'type', part: 'invoice_number' });
  const next = save(start, start.state.values, ['invoice_number']);
  expect(nextQuestion(next)).toEqual({ kind: 'type', part: 'supplier' });
  expect(nextQuestion(save(next, { ...next.state.values, supplier: 'Cedar Lane' }))).toBeNull();
});

test('a lira total that lost its thousands can be put right with one tap', () => {
  expect(lostThousands({ ...VALUES, total: '166.5', total_lbp: '14901.75' })).toBe('14901750');
  expect(lostThousands({ ...VALUES, total: '166.5', total_lbp: '14.5' })).toBeNull(); // still too little
  expect(lostThousands({ ...VALUES, total_lbp: '7208.1234' })).toBeNull(); // no whole number of lira
});
