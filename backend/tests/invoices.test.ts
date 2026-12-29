import { expect, test } from 'vitest';
import { type Json, PNG, type Person, reading, setup, statuses, times } from './helpers.ts';

const app = setup();
const json = (body: unknown) => ({ json: body });
const path = async (person: Person) => `/invoices/${(await person.upload()).id}`;

test('an easy invoice is read, approved and exported', async () => {
  const ali = await app.signUp('ali');
  const uploaded = await ali.upload();
  expect([uploaded.status, uploaded.total, uploaded.lines]).toEqual(['reading', null, []]);
  const at = `/invoices/${uploaded.id}`;
  const invoice = await ali.call('GET', at);
  expect([invoice.status, invoice.flags, app.ai.seen]).toEqual(['ready', [], [PNG]]);
  expect([invoice.total, invoice.lines[1].unit_price, app.ai.seconds]).toEqual(['38.3', '2.75', 300]);

  const approved = await ali.call('POST', `${at}/approve`);
  expect([approved.status, approved.approved_by]).toEqual(['approved', 'ali']);
  expect(Date.parse(approved.approved_at)).toBeGreaterThan(Date.now() - 60_000);

  const month = await ali.call('GET', `/shops/${ali.shop}/export?month=2027-01`);
  expect(month).toEqual({
    shop: 'دكان الحي',
    month: '2027-01',
    rows: [
      {
        id: uploaded.id, date: '2027-01-14', supplier: 'مؤسسة النور للتجارة', invoice_number: '0417', currency: 'USD', subtotal: '34.5',
        tax: '3.8', shipping_and_rounding: '0', total: '38.3', total_lbp: null, checked_by: 'ali',
      },
    ],
    totals: [{ currency: 'USD', subtotal: '34.5', tax: '3.8', shipping_and_rounding: '0', total: '38.3', total_lbp: '0' }],
  });
});

test('nothing in doubt can be approved', async () => {
  const ali = await app.signUp('ali');
  Object.assign(app.ai, { flags: { 'line 2': ['reads_differ'] }, other: { 'line 2': { quantity: 9 } } });
  const at = await path(ali);
  const invoice = await ali.call('GET', at);
  expect(invoice.status).toBe('needs_check');
  expect(invoice.flags).toEqual([{ part: 'line 2', reasons: ['reads_differ'], other_values: { quantity: 9 } }]);

  const refused = await ali.call('POST', `${at}/approve`, 409);
  expect(refused.error).toMatchObject({ code: 'open_questions', details: ['line 2'] });

  const checked = await ali.call('PATCH', at, 200, json({ confirm: ['line 2'] }));
  expect([checked.status, checked.confirmed]).toEqual(['ready', ['line 2']]);
  await ali.call('POST', `${at}/approve`);
});

test('correcting a value', async () => {
  const ali = await app.signUp('ali');
  Object.assign(app.ai, { answer: reading({ total: 83.3 }), flags: { totals: ['maths'] } });
  const at = await path(ali);
  const wrong = await ali.call('PATCH', at, 200, json({ total: '33.8' }));
  expect([wrong.status, wrong.flags[0].reasons]).toEqual(['needs_check', ['maths']]);
  const right = await ali.call('PATCH', at, 200, json({ total: 38.3 }));
  expect([right.status, right.flags, right.total]).toEqual(['ready', [], '38.3']);
  // What the AI read stays, to measure it later
  const [row] = await app.rows('SELECT ai_reading, ai_model FROM invoices');
  expect([JSON.parse(row?.ai_reading).invoice.total, row?.ai_model]).toEqual([83.3, 'fake']);
});

test('replacing the lines', async () => {
  const ali = await app.signUp('ali');
  const at = await path(ali);
  const { lines } = await ali.call('GET', at);
  const shorter = await ali.call('PATCH', at, 200, json({ lines: lines.slice(0, 1) }));
  expect(shorter.flags.map((flag: Json) => flag.part)).toEqual(['line list']);
  const back = await ali.call('PATCH', at, 200, json({ lines }));
  expect([back.flags, back.lines]).toEqual([[], lines]);
  const typed = await ali.call('PATCH', at, 200, json({ lines: [{ line_total: '34.5' }] }));
  expect(typed.lines).toEqual([{ description: null, quantity: null, unit_price: null, discount: null, line_total: '34.5' }]);
});

test('an entry needs its date, even if a person confirms', async () => {
  const ali = await app.signUp('ali');
  Object.assign(app.ai, { answer: reading({ date: null }), flags: { date: ['unreadable'] } });
  const at = await path(ali);
  await ali.call('PATCH', at, 200, json({ confirm: ['date'] }));
  const refused = await ali.call('POST', `${at}/approve`, 409);
  expect(refused.error).toMatchObject({ code: 'missing_values', details: ['date'] });
});

test('changes that make no sense', async () => {
  const ali = await app.signUp('ali');
  const at = await path(ali);
  const before = await ali.call('GET', at);
  for (const body of [
    { total: 'abc' }, { total: '1.23456' }, { total: 'NaN' }, { total: '1e30' }, { total: true }, { currency: 'dollars' },
    { date: '2027-13-01' }, { date: '2027-02-30' }, { supplier: '' }, { status: 'approved' }, { confirm: ['line 9'] },
    { lines: [{ price: 1 }] }, [], 'total',
  ]) {
    await ali.call('PATCH', at, 422, json(body));
  }
  expect(await ali.call('GET', at)).toEqual(before);
});

test('an approved invoice is locked until it is reopened', async () => {
  const ali = await app.signUp('ali');
  const at = await path(ali);
  await ali.call('POST', `${at}/reopen`, 409);
  await ali.call('POST', `${at}/approve`);
  await ali.call('PATCH', at, 409, json({ total: '1' }));
  await ali.call('POST', `${at}/approve`, 409);
  await ali.call('DELETE', at, 409);
  const reopened = await ali.call('POST', `${at}/reopen`);
  expect([reopened.status, reopened.approved_by, reopened.approved_at]).toEqual(['ready', null, null]);
});

test('a failed read can be tried again', async () => {
  const ali = await app.signUp('ali');
  app.ai.failure = 'daily_limit';
  const at = await path(ali);
  expect(await ali.call('GET', at)).toMatchObject({ status: 'failed', failure: 'daily_limit' });
  await ali.call('POST', `${at}/approve`, 409);
  expect((await ali.call('PATCH', at, 200, json({}))).status).toBe('failed');

  app.ai.failure = null;
  expect(await ali.call('POST', `${at}/read-again`)).toMatchObject({ status: 'reading', failure: null });
  await app.drain();
  expect(await ali.call('GET', at)).toMatchObject({ status: 'ready', failure: null });
  await ali.call('POST', `${at}/read-again`, 409);
});

test('a failed read can be typed by hand', async () => {
  const ali = await app.signUp('ali');
  app.ai.failure = new Error('something nobody expected');
  const at = await path(ali);
  expect((await ali.call('GET', at)).failure).toBe('ai_unavailable');
  expect(await ali.call('PATCH', at, 200, json(reading()))).toMatchObject({ status: 'ready', failure: null });
  await ali.call('POST', `${at}/approve`);
});

test('an unexpected error is no reason to hang', async () => {
  const ali = await app.signUp('ali');
  app.ai.answer = {} as never;
  const at = await path(ali);
  expect(await ali.call('GET', at)).toMatchObject({ status: 'failed', failure: 'internal_error' });
});

test('nothing can be changed while the AI works', async () => {
  const ali = await app.signUp('ali');
  app.ai.during = async () => {
    const [invoice] = (await ali.call('GET', `/shops/${ali.shop}/invoices`)).items;
    expect(invoice.status).toBe('reading');
    const at = `/invoices/${invoice.id}`;
    await ali.call('PATCH', at, 409, json({ total: '1' }));
    for (const [method, more] of [['POST', '/approve'], ['DELETE', ''], ['DELETE', '/photo'], ['POST', '/read-again']]) {
      await ali.call(method as string, at + more, 409);
    }
  };
  expect((await ali.uploaded()).status).toBe('ready');
});

test('a read that was interrupted does not hang forever', async () => {
  const ali = await app.signUp('ali');
  const uploaded = await ali.call('POST', `/shops/${ali.shop}/invoices`, 201, { file: PNG }); // the queue never comes
  expect((await ali.call('GET', `/invoices/${uploaded.id}`)).status).toBe('reading');
  await app.rows("UPDATE invoices SET reading_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 second')");
  const [listed] = (await ali.call('GET', `/shops/${ali.shop}/invoices?status=failed`)).items;
  expect(listed).toMatchObject({ id: uploaded.id, status: 'failed', failure: 'interrupted' });

  await app.drain(); // and if the queue comes after all, it changes nothing
  expect([app.ai.seen.length, (await ali.call('GET', `/invoices/${uploaded.id}`)).status]).toEqual([0, 'failed']);
});

test('the queue can bring an invoice twice, or one that is gone', async () => {
  const ali = await app.signUp('ali');
  const invoice = await ali.uploaded();
  app.queued.push({ invoice_id: invoice.id }, { invoice_id: 999 });
  await app.drain();
  expect([app.ai.seen.length, await ali.call('GET', `/invoices/${invoice.id}`)]).toEqual([1, invoice]);

  // Both at the same moment: one answer is kept, and never half of each
  const { id } = await ali.call('POST', `/shops/${ali.shop}/invoices`, 201, { file: PNG });
  app.queued.push({ invoice_id: id });
  await Promise.all([app.drain(), app.drain()]);
  expect((await ali.call('GET', `/invoices/${id}`)).status).toBe('ready');
});

test('when the queue is full, the photo is kept for later', async () => {
  const ali = await app.signUp('ali');
  app.queueIsDown = true;
  const refused = await ali.upload();
  expect(refused).toMatchObject({ status: 'failed', failure: 'internal_error', has_photo: true });
  app.queueIsDown = false;
  await ali.call('POST', `/invoices/${refused.id}/read-again`);
  await app.drain();
  expect((await ali.call('GET', `/invoices/${refused.id}`)).status).toBe('ready');
});

test('two people approving at once', async () => {
  const [ali, rana] = [await app.signUp('ali'), await app.signUp('rana', 'accountant')];
  await ali.call('POST', `/shops/${ali.shop}/accountants`, 201, json({ email: rana.email }));
  const at = await path(ali);
  const answers = await Promise.all([ali, rana].map((person) => person.send('POST', `${at}/approve`)));
  expect(statuses(answers)).toEqual([200, 409]);
});

test('two people editing at once: both changes stay', async () => {
  const ali = await app.signUp('ali');
  const at = await path(ali);
  const changes = [{ supplier: 'One' }, { invoice_number: 'Two' }, { total_lbp: '3427850' }, { confirm: ['totals'] }];
  await Promise.all(changes.map((change) => ali.call('PATCH', at, 200, json(change))));
  expect(await ali.call('GET', at)).toMatchObject({
    supplier: 'One', invoice_number: 'Two', total_lbp: '3427850', confirmed: ['totals'],
  });
});

test('another shop sees nothing', async () => {
  const [ali, omar] = [await app.signUp('ali'), await app.signUp('omar')];
  const at = await path(ali);
  await omar.upload({ shop: ali.shop, status: 404 });
  await omar.call('PATCH', at, 404, json({ total: '1' }));
  for (const line of [
    `GET ${at}`, `DELETE ${at}`, `GET ${at}/photo`, `DELETE ${at}/photo`, `POST ${at}/approve`, `POST ${at}/reopen`,
    `POST ${at}/read-again`, `GET /shops/${ali.shop}/invoices`, `GET /shops/${ali.shop}/export?month=2027-01`,
  ]) {
    const [method = '', url = ''] = line.split(' ');
    await omar.call(method, url, 404);
  }
  expect((await ali.call('GET', at)).status).toBe('ready');
  expect(await app.photosInR2()).toBe(1);
});

test('the photo can be seen and deleted', async () => {
  const ali = await app.signUp('ali');
  const at = await path(ali);
  const photo = await ali.send('GET', `${at}/photo`);
  expect(new Uint8Array(await photo.arrayBuffer())).toEqual(PNG);
  expect(photo.headers.get('Content-Type')).toBe('image/png');
  expect(photo.headers.get('Cache-Control')).toBe('private, no-store');
  expect((await ali.call('DELETE', `${at}/photo`)).has_photo).toBe(false);
  await ali.call('GET', `${at}/photo`, 404);
  expect([(await ali.call('GET', at)).total, await app.photosInR2()]).toEqual(['38.3', 0]);
});

test('deleting an invoice deletes its photo', async () => {
  const ali = await app.signUp('ali');
  const at = await path(ali);
  expect(await app.photosInR2()).toBe(1);
  await ali.call('DELETE', at, 204);
  await ali.call('GET', at, 404);
  expect([await app.photosInR2(), await app.rows('SELECT id FROM invoices')]).toEqual([0, []]);
});

test('a photo that is sent again with the same key is the same invoice', async () => {
  const ali = await app.signUp('ali');
  const rima = await app.signUp('rima');
  const send = (person: Person, key: string) =>
    person.send('POST', `/shops/${person.shop}/invoices`, { file: PNG, headers: { 'Idempotency-Key': key } });
  const id = async (answer: Response) => ((await answer.json()) as Json).id as number;

  const first = await id(await send(ali, 'one'));
  expect(await id(await send(ali, 'one'))).toBe(first);
  await app.drain();
  const again = await send(ali, 'one');
  expect([again.status, ((await again.json()) as Json).status, app.ai.seen.length]).toEqual([201, 'ready', 1]);
  expect(await id(await send(ali, 'two'))).not.toBe(first);
  expect(await id(await send(rima, 'one'))).not.toBe(first); // another shop

  const atOnce = await Promise.all(times(5).map(async () => id(await send(ali, 'three'))));
  expect(new Set(atOnce).size).toBe(1);
  expect((await app.rows('SELECT id FROM invoices')).length).toBe(4);
  expect(await app.photosInR2()).toBe(4); // no photo is left behind
});

test('files that are not photos', async () => {
  const ali = await app.signUp('ali');
  const refused = async (file: Uint8Array) => (await ali.upload({ file, status: 422 })).error;
  expect((await refused(Buffer.from('MZ not a photo'))).code).toBe('bad_file');
  expect((await refused(Buffer.from('%PDF-1.7'))).message).toContain('PDF');
  for (const size of [701, 5000]) {
    expect((await refused(Buffer.concat([PNG, Buffer.alloc(size * 1024)]))).message).toBe('The file is larger than 700 KB');
  }
  await ali.call('POST', `/shops/${ali.shop}/invoices`, 422, json({ file: 'x' }));
  expect([app.ai.seen, await app.rows('SELECT id FROM invoices'), await app.photosInR2()]).toEqual([[], [], 0]);
});

test('the list by month and status', async () => {
  const ali = await app.signUp('ali');
  const first = await ali.upload();
  app.ai.answer.date = '2027-02-28';
  app.ai.flags = { supplier: ['reads_differ'] };
  const second = await ali.upload();
  app.ai.answer.date = null;
  const third = await ali.upload();
  const at = `/shops/${ali.shop}/invoices`;
  const ids = async (query: string) => (await ali.call('GET', at + query)).items.map((item: Json) => item.id);

  expect(await ids('')).toEqual([first.id, second.id, third.id]); // without a date: at the end
  expect(await ids('?month=2027-01')).toEqual([first.id]);
  expect(await ids('?month=2027-02')).toEqual([second.id]);
  expect(await ids('?month=2027-03')).toEqual([]);
  expect(await ids(`?month=${new Date().toISOString().slice(0, 7)}`)).toEqual([third.id]); // the day it arrived
  expect(await ids('?status=needs_check')).toEqual([second.id, third.id]);
  expect(await ids('?status=ready,needs_check')).toEqual([first.id, second.id, third.id]);
  const page = await ali.call('GET', `${at}?page=2&page_size=1`);
  expect(page).toMatchObject({ items: [{ id: second.id }], total: 3, page: 2, page_size: 1 });
  for (const wrong of ['page=0', 'page_size=201', 'status=new', 'status=ready,new', 'month=x']) await ali.call('GET', `${at}?${wrong}`, 422);
});

test('only approved invoices are exported', async () => {
  const ali = await app.signUp('ali');
  await ali.call('POST', `${await path(ali)}/approve`);
  await ali.upload();
  const month = await ali.call('GET', `/shops/${ali.shop}/export?month=2027-01`);
  expect([month.rows.length, month.totals.length]).toEqual([1, 1]);
});

test('no digit of a long amount is lost', async () => {
  const ali = await app.signUp('ali');
  app.ai.answer = reading({ total_lbp: 123456789012.25 });
  Object.assign(app.ai.answer.lines[0] as object, { unit_price: 1.5004 });
  const at = await path(ali);
  const invoice = await ali.call('GET', at);
  expect([invoice.total_lbp, invoice.lines[0].unit_price]).toEqual(['123456789012.25', '1.5004']);
  expect((await ali.call('PATCH', at, 200, json({ total_lbp: '12345678901234.5678' }))).total_lbp).toBe('12345678901234.5678');
});

test('an amount that is too long to be true is never dropped silently', async () => {
  const ali = await app.signUp('ali');
  app.ai.answer = reading({ total_lbp: 1e21 });
  expect(await ali.uploaded()).toMatchObject({ status: 'failed', failure: 'unusable_reply' });
});

test('text on an invoice cannot do anything in the database', async () => {
  const ali = await app.signUp('ali');
  const supplier = `'; DROP TABLE invoices; -- "$.total" \\ {"a":1}`;
  app.ai.answer = reading({ supplier });
  expect((await ali.uploaded()).supplier).toBe(supplier);
});

test('many uploads at once are all read', async () => {
  const ali = await app.signUp('ali');
  const uploads = await Promise.all(times(12).map(() => ali.send('POST', `/shops/${ali.shop}/invoices`, { file: PNG })));
  expect(new Set(statuses(uploads))).toEqual(new Set([201]));
  await Promise.all([app.drain(), app.drain(), app.drain()]);
  expect((await ali.call('GET', `/shops/${ali.shop}/invoices?status=ready`)).total).toBe(12);
});
