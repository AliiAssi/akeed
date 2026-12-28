import type { Reading } from '@akeed/shared/reading';
import { expect, test } from 'vitest';
import { type Json, type Person, reading, setup, statuses, times } from './helpers.ts';

const app = setup();
const at = (invoice: Json) => `/invoices/${invoice.id}`;

/** The easy invoice, then a second one read as the same but for `changes`. */
async function two(person: Person, changes: Partial<Reading['invoice']> = {}): Promise<[Json, Json]> {
  app.ai.answer = reading();
  const first = await person.upload();
  app.ai.answer = reading(changes);
  const second = await person.uploaded();
  return [await person.call('GET', at(first)), second];
}

test('both copies show the warning', async () => {
  const ali = await app.signUp('ali');
  const [first, second] = await two(ali);
  expect([first.possible_duplicate_of, second.possible_duplicate_of]).toEqual([[second.id], [first.id]]);
  const { items } = await ali.call('GET', `/shops/${ali.shop}/invoices`);
  expect(items.map((item: Json) => item.possible_duplicate_of)).toEqual([[second.id], [first.id]]);
});

test('the same invoice, read a little differently', async () => {
  const ali = await app.signUp('ali');
  for (const changes of [
    { invoice_number: 'INV-٤١٧' },
    { supplier: 'Al Nour', date: '2027-01-15' }, // the number is enough
    { invoice_number: null }, // the supplier and the day are enough
    { invoice_number: '0471', supplier: 'مؤسسه  النور للتجاره' },
  ]) {
    const [first, second] = await two(ali, changes);
    expect(second.possible_duplicate_of, JSON.stringify(changes)).toEqual([first.id]);
    for (const invoice of [first, second]) await ali.call('DELETE', at(invoice), 204);
  }
});

test('a different invoice', async () => {
  const ali = await app.signUp('ali');
  for (const changes of [
    { total: 38.4 },
    { currency: 'LBP' },
    { invoice_number: '0418', date: '2027-01-15' }, // the same order the next day
    { invoice_number: '0418', supplier: 'Al Amal' },
    { invoice_number: null, supplier: null },
    { total: null },
  ]) {
    const [first, second] = await two(ali, changes);
    expect([first.possible_duplicate_of, second.possible_duplicate_of], JSON.stringify(changes)).toEqual([[], []]);
    for (const invoice of [first, second]) await ali.call('DELETE', at(invoice), 204);
  }
});

test('numbers without digits are not the same number', async () => {
  const ali = await app.signUp('ali');
  app.ai.answer = reading({ invoice_number: 'A', supplier: 'One' });
  await ali.upload();
  app.ai.answer = reading({ invoice_number: 'B', supplier: 'Two' });
  expect((await ali.uploaded()).possible_duplicate_of).toEqual([]);
});

test('another shop can have the same invoice', async () => {
  const [ali, omar] = [await app.signUp('ali'), await app.signUp('omar')];
  await ali.call('POST', `${at(await ali.upload())}/approve`);
  const invoice = await omar.uploaded();
  expect(invoice.possible_duplicate_of).toEqual([]);
  await omar.call('POST', `${at(invoice)}/approve`);
});

test('the second copy cannot be approved and is not exported', async () => {
  const ali = await app.signUp('ali');
  const [first, second] = await two(ali);
  await ali.call('POST', `${at(first)}/approve`);
  const refused = await ali.call('POST', `${at(second)}/approve`, 409);
  expect(refused.error).toMatchObject({ code: 'possible_duplicate', details: [first.id] });
  const month = await ali.call('GET', `/shops/${ali.shop}/export?month=2027-01`);
  expect([month.rows.length, month.totals[0].total]).toEqual([1, '38.3']);

  await ali.call('DELETE', at(second), 204);
  expect((await ali.call('GET', at(first))).possible_duplicate_of).toEqual([]);
});

test('a person can say they are different', async () => {
  const ali = await app.signUp('ali');
  const [first, second] = await two(ali);
  await ali.call('POST', `${at(first)}/approve`);
  const answered = await ali.call('PATCH', at(second), 200, { json: { not_duplicate_of: [first.id] } });
  expect([answered.possible_duplicate_of, answered.status]).toEqual([[], 'ready']);
  await ali.call('POST', `${at(second)}/approve`);
  expect((await ali.call('GET', at(first))).possible_duplicate_of).toEqual([]); // answered for both

  // A third copy is a new question
  const third = await ali.upload();
  const refused = await ali.call('POST', `${at(third)}/approve`, 409);
  expect(refused.error.details).toEqual([first.id, second.id]);
});

test('only the shown copies can be answered', async () => {
  const ali = await app.signUp('ali');
  const [first, second] = await two(ali, { total: 50 });
  for (const wrong of [first.id, second.id, 999]) {
    await ali.call('PATCH', at(second), 422, { json: { supplier: 'x', not_duplicate_of: [wrong] } });
  }
  expect((await ali.call('GET', at(second))).supplier).not.toBe('x'); // all of it, or nothing
});

test('correcting a value can reveal a copy', async () => {
  const ali = await app.signUp('ali');
  const [first, second] = await two(ali, { total: 83.3 });
  await ali.call('POST', `${at(first)}/approve`);
  const fixed = await ali.call('PATCH', at(second), 200, { json: { total: '38.30' } });
  expect(fixed.possible_duplicate_of).toEqual([first.id]);
  await ali.call('POST', `${at(second)}/approve`, 409);
});

test('two copies approved at the same moment', async () => {
  const [ali, rana] = [await app.signUp('ali'), await app.signUp('rana', 'accountant')];
  await ali.call('POST', `/shops/${ali.shop}/accountants`, 201, { json: { email: rana.email } });
  for (const _ of times(10)) {
    const pair = await two(ali);
    const answers = await Promise.all([ali, rana].map((person, i) => person.send('POST', `${at(pair[i] as Json)}/approve`)));
    expect(statuses(answers)).toEqual([200, 409]);
    expect(await app.rows("SELECT count(*) AS n FROM invoices WHERE status = 'approved'")).toEqual([{ n: 1 }]);
    await app.rows('DELETE FROM invoices');
  }
});
