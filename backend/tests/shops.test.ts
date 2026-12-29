import { expect, test } from 'vitest';
import { setup, times } from './helpers.ts';

const app = setup();
const MONTH = '/shops?month=2027-01';

test('a shop chooses its accountant', async () => {
  const [ali, rana] = [await app.signUp('ali'), await app.signUp('rana', 'accountant')];
  expect(await rana.call('GET', MONTH)).toEqual([]);

  const path = `/shops/${ali.shop}/accountants`;
  for (const _ of times(2)) await ali.call('POST', path, 201, { json: { email: 'RANA@it.test' } }); // twice changes nothing
  expect((await ali.call('GET', path)).map((user: { name: string }) => user.name)).toEqual(['rana']);
  expect(await rana.call('GET', MONTH)).toMatchObject([{ name: 'دكان الحي' }]);

  await ali.call('DELETE', `${path}/${rana.id}`, 204);
  await ali.call('DELETE', `${path}/${rana.id}`, 404);
  expect(await rana.call('GET', MONTH)).toEqual([]);
});

test('who may choose the accountant', async () => {
  const [ali, rana, omar] = [await app.signUp('ali'), await app.signUp('rana', 'accountant'), await app.signUp('omar')];
  const path = `/shops/${ali.shop}/accountants`;
  const email = (name: string) => ({ json: { email: `${name}@it.test` } });
  await ali.call('POST', path, 404, email('nobody'));
  await ali.call('POST', path, 404, email('omar')); // a shop, not an accountant
  await omar.call('POST', path, 404, email('rana'));
  await rana.call('POST', path, 404, email('rana'));
  await ali.call('POST', path, 201, email('rana'));
  await rana.call('GET', path, 403);
});

test('the month of every client', async () => {
  const [ali, rana] = [await app.signUp('ali'), await app.signUp('rana', 'accountant')];
  const omar = await app.signUp('omar', 'shop', 'Al Amal');
  for (const shop of [ali, omar]) {
    await shop.call('POST', `/shops/${shop.shop}/accountants`, 201, { json: { email: rana.email } });
  }
  const first = await ali.upload();
  await ali.upload();
  app.ai.answer.date = '2027-02-01';
  await ali.upload();
  await rana.call('POST', `/invoices/${first.id}/approve`);

  expect(await rana.call('GET', MONTH)).toEqual([
    { id: omar.shop, name: 'Al Amal', received: 0, approved: 0, ready: 0, needs_check: 0, failed: 0, reading: 0 },
    { id: ali.shop, name: 'دكان الحي', received: 2, approved: 1, ready: 1, needs_check: 0, failed: 0, reading: 0 },
  ]);
  for (const wrong of ['january', '2027-13', '2027-1']) await rana.call('GET', `/shops?month=${wrong}`, 422);
  await rana.call('GET', '/shops', 422);
});
