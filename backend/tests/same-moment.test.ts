import { expect, test } from 'vitest';
import { InvoiceRepository } from '../src/infrastructure/repositories/invoice-repository.ts';
import { UserRepository } from '../src/infrastructure/repositories/user-repository.ts';
import { type Person, setup } from './helpers.ts';

/**
 * Two people at the same moment, without luck: the second one acts exactly after the first one has
 * looked at the invoice, and before the first one saves.
 */
const app = setup();

function afterLooking(meanwhile: () => Promise<unknown>): void {
  let isFirst = true;
  app.prepare = (container) =>
    container.singleton('invoices', () => {
      const invoices = new InvoiceRepository(app.env.DB);
      const find = invoices.find.bind(invoices);
      invoices.find = async (...args) => {
        const found = await find(...args);
        if (isFirst) {
          isFirst = false;
          await meanwhile();
        }
        return found;
      };
      return invoices;
    });
}

async function invoice(): Promise<[Person, string]> {
  const ali = await app.signUp('ali');
  return [ali, `/invoices/${(await ali.upload()).id}`];
}
const change = (json: unknown) => ({ json });

test('both changes stay', async () => {
  const [ali, at] = await invoice();
  afterLooking(() => ali.call('PATCH', at, 200, change({ supplier: 'One' })));
  await ali.call('PATCH', at, 200, change({ invoice_number: 'Two' }));
  expect(await ali.call('GET', at)).toMatchObject({ supplier: 'One', invoice_number: 'Two' });
});

test('a new question stops the approval', async () => {
  const [ali, at] = await invoice();
  afterLooking(() => ali.call('PATCH', at, 200, change({ total: '99' })));
  expect((await ali.call('POST', `${at}/approve`, 409)).error.code).toBe('open_questions');
});

test('only one of them approves', async () => {
  const [ali, at] = await invoice();
  afterLooking(() => ali.call('POST', `${at}/approve`));
  await ali.call('POST', `${at}/approve`, 409);
});

test('an approved invoice is not changed or deleted', async () => {
  const [ali, at] = await invoice();
  for (const [method, options] of [['PATCH', change({ total: '99' })], ['DELETE', {}]] as const) {
    afterLooking(() => ali.call('POST', `${at}/approve`));
    await ali.call(method, at, 409, options);
    expect(await ali.call('GET', at)).toMatchObject({ status: 'approved', total: '38.3' });
    await ali.call('POST', `${at}/reopen`);
  }
});

test('a copy approved just before us stops the approval', async () => {
  const [ali, at] = await invoice();
  const copy = `/invoices/${(await ali.upload()).id}`;
  afterLooking(() => ali.call('POST', `${copy}/approve`));
  expect((await ali.call('POST', `${at}/approve`, 409)).error.code).toBe('possible_duplicate');
});

test('an invoice that keeps changing is an answer, and not an endless wait', async () => {
  const [ali, at] = await invoice();
  app.prepare = (container) =>
    container.singleton('invoices', () => {
      const invoices = new InvoiceRepository(app.env.DB);
      invoices.update = async () => false;
      return invoices;
    });
  expect((await ali.call('PATCH', at, 409, change({ total: '99' }))).error.message).toContain('Somebody else');
});

test('two clicks on Google move an account once', async () => {
  const { id } = await app.signUp('ali');
  const users = new UserRepository(app.env.DB);
  expect(await users.moveToGoogle(id, 'g-1')).toMatchObject({ token_version: 1 });
  expect(await users.moveToGoogle(id, 'g-1')).toBeNull();
  expect(await users.get(id)).toMatchObject({ token_version: 1 }); // so the first sign-in still works
});
