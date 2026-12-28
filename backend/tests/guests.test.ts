import type { Reading } from '@akeed/shared/reading';
import { beforeEach, expect, test } from 'vitest';
import { SAMPLES } from '../src/application/services/guest/samples.ts';
import { cleanPhoto } from '../src/application/services/invoices/photos.ts';
import { parseReading } from '../src/application/services/invoices/values.ts';
import { createAccessToken, createGuestToken } from '../src/core/auth.ts';
import { normalIp } from '../src/presentation/guests.ts';
import { type Json, PNG, SECRET, reading, setup, statuses, times } from './helpers.ts';

const app = setup();
let now: number;

/** One browser at one IP address. */
class Guest {
  headers: Record<string, string>;

  constructor(ip = '203.0.113.7') {
    this.headers = { 'CF-Connecting-IP': ip };
  }

  async start(): Promise<Json> {
    const response = await app.request('GET', '/api/v1/guest', { headers: this.headers });
    expect(response.status).toBe(200);
    const status = (await response.json()) as Json;
    this.headers['X-Guest-Token'] = status.guest_token;
    return status;
  }

  sample(number = 1, status = 200): Promise<Json> {
    return this.read(`/samples/${number}/read`, status);
  }

  photo(file = PNG, status = 200): Promise<Json> {
    return this.read('/read', status, file);
  }

  private async read(path: string, status: number, file?: Uint8Array): Promise<Json> {
    const response = await app.request('POST', `/api/v1/guest${path}`, { headers: this.headers, ...(file && { file }) });
    expect(response.status, await response.clone().text()).toBe(status);
    return (await response.json()) as Json;
  }
}

async function guest(ip?: string): Promise<Guest> {
  const someone = new Guest(ip);
  await someone.start();
  return someone;
}

beforeEach(() => {
  now = Date.now();
  app.env.GUEST_READS_PER_DAY = '100';
  // A saved reading that no live one looks like
  const saved: Reading = { invoice: reading({ supplier: 'SAVED' }), flags: {}, other_values: {}, model: 'then', seconds: 1, tokens: 1 };
  const samples = Object.fromEntries(Object.entries(SAMPLES).map(([n, { photo }]) => [n, { photo, reading: saved }]));
  app.prepare = (container) => container.singleton('samples', () => samples).singleton('now', () => () => now);
});

test('a guest sees the values and the yellow marks', async () => {
  Object.assign(app.ai, { flags: { date: ['reads_differ'] }, other: { date: { date: '2027-01-24' } } });
  const answer = await (await guest()).photo();
  expect(answer).toMatchObject({ supplier: 'مؤسسة النور للتجارة', total: '38.3', saved: false, reads_left: 4 });
  expect(answer.flags).toEqual([{ part: 'date', reasons: ['reads_differ'], other_values: { date: '2027-01-24' } }]);
  // 90 seconds: every model gets its turn before the guest gives up
  expect([app.ai.seen, app.ai.seconds]).toEqual([[PNG], 90]);
  for (const ours of ['id', 'raw', 'model']) expect(answer).not.toHaveProperty(ours);
});

test('nothing of a guest is stored', async () => {
  await (await guest('198.51.100.23')).photo();
  expect([await app.photosInR2(), await app.rows('SELECT id FROM invoices')]).toEqual([0, []]);
  // Only counts, and neither the address nor the browser can be read in them
  const kept = await app.rows('SELECT who, reads FROM guest_usage');
  expect(kept.map(({ reads }) => reads)).toEqual([1, 1, 1]);
  expect(JSON.stringify(kept)).not.toContain('198.51');
  expect(kept.filter(({ who }) => /^[0-9a-f]{64}$/.test(who))).toHaveLength(2);
});

test('the samples', async () => {
  const { samples } = await new Guest().start();
  expect(samples).toEqual([1, 2, 3]);
  for (const number of samples) {
    const photo = await app.request('GET', `/api/v1/guest/samples/${number}/photo`);
    expect(photo.headers.get('Content-Type')).toBe('image/png');
    expect((await (await guest()).sample(number)).saved).toBe(false);
    // Read live, and it is the one we showed
    expect(Buffer.from(app.ai.seen.at(-1) as Uint8Array).equals(Buffer.from(await photo.arrayBuffer()))).toBe(true);
  }
  await (await guest()).sample(4, 404);
  expect((await app.request('GET', '/api/v1/guest/samples/4/photo')).status).toBe(404);
});

test('five a day for one browser', async () => {
  const someone = await guest();
  for (const left of [4, 3, 2, 1, 0]) expect((await someone.sample()).reads_left).toBe(left);
  for (const { error } of [await someone.sample(1, 429), await someone.photo(PNG, 429)]) {
    expect(error).toMatchObject({ code: 'guest_limit', details: { limit: 'browser' } });
  }
  expect(app.ai.seen).toHaveLength(5);
  expect(await someone.start()).toMatchObject({ reads_left: 0, reads_per_day: 5 });
  expect((await (await guest()).sample()).reads_left).toBe(4); // another browser
});

test('clicking many times at once does not pass the limit', async () => {
  const { headers } = await guest();
  const answers = await Promise.all(times(12).map(() => app.request('POST', '/api/v1/guest/samples/1/read', { headers })));
  expect(statuses(answers)).toEqual([...times(5).map(() => 200), ...times(7).map(() => 429)]);
  expect(app.ai.seen).toHaveLength(5);
});

test('many guests at once do not pass the total', async () => {
  app.env.GUEST_READS_PER_DAY = '4';
  const guests = await Promise.all(times(10).map((i) => guest(`203.0.113.${i}`)));
  const answers = await Promise.all(
    guests.map(({ headers }) => app.request('POST', '/api/v1/guest/read', { headers, file: PNG })),
  );
  expect(statuses(answers)).toEqual([...times(4).map(() => 200), ...times(6).map(() => 429)]);
  expect(app.ai.seen).toHaveLength(4);
});

test('a new token does not pass the limit of the IP address', async () => {
  app.env.GUEST_READS_PER_IP = '6';
  for (const _ of times(6)) await (await guest()).sample();
  expect((await (await guest()).sample(1, 429)).error.details.limit).toBe('ip');
  expect((await (await guest('203.0.113.8')).sample()).saved).toBe(false);
});

test('the total of all guests', async () => {
  app.env.GUEST_READS_PER_DAY = '2';
  const [first, second] = [await guest('203.0.113.1'), await guest('203.0.113.2')];
  await first.sample();
  expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('guests used all their reads'));
  await second.photo();
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('guests used all their reads'));

  // Samples go on with the saved reading, and it costs the guest nothing
  expect(await first.sample()).toMatchObject({ saved: true, supplier: 'SAVED', reads_left: 4 });
  expect((await first.photo(PNG, 429)).error.details.limit).toBe('everybody');
  expect(await first.start()).toMatchObject({ samples_only: true, reads_left: 4 });
  expect(app.ai.seen).toHaveLength(2);
});

test('guests can be switched off', async () => {
  app.env.GUEST_READS_PER_DAY = '0';
  const someone = await guest();
  expect((await someone.sample()).saved).toBe(true);
  await someone.photo(PNG, 429);
  expect(app.ai.seen).toEqual([]);
});

test('shops have no guest limit', async () => {
  app.env.GUEST_READS_PER_DAY = '1';
  const ali = await app.signUp('ali');
  await (await guest()).sample();
  for (const _ of times(3)) await ali.upload();
  expect(app.ai.seen).toHaveLength(4);
});

test.each([new Error('gone'), 'daily_limit', 'unusable_reply'] as const)('when the AI fails: %s', async (failure) => {
  app.ai.failure = failure;
  const someone = await guest();
  expect(await someone.sample()).toMatchObject({ saved: true, reads_left: 5 }); // not the guest's fault
  const isLimit = failure === 'daily_limit';
  const { error } = await someone.photo(PNG, isLimit ? 429 : 502);
  expect(error.code).toBe(isLimit ? 'guest_limit' : 'reading_failed');
  expect((await someone.start()).reads_left).toBe(5);
});

test('a slow AI does not keep the guest waiting', async () => {
  app.env.GUEST_TIMEOUT_SECONDS = '0.05';
  app.ai.during = () => new Promise((done) => setTimeout(done, 500));
  const someone = await guest();
  expect((await someone.sample()).saved).toBe(true);
  expect((await someone.photo(PNG, 502)).error.message).toContain('timeout');
});

test('bad files', async () => {
  const someone = await guest();
  for (const text of ['', '<html>', 'MZ']) {
    expect((await someone.photo(Buffer.from(text), 422)).error.code).toBe('bad_file');
  }
  expect([app.ai.seen, (await someone.start()).reads_left]).toEqual([[], 5]);

  // One that only the AI service notices: the guest gets it back, but it cannot go on forever
  Object.assign(app.env, { GUEST_READS_PER_IP: '3', GUEST_READS_PER_DAY: '3' });
  app.ai.failure = 'bad_file';
  for (const _ of times(3)) expect((await someone.photo(PNG, 422)).error.code).toBe('bad_file');
  expect((await someone.photo(PNG, 429)).error.details.limit).toBe('ip');
  app.ai.failure = null;
  expect((await (await guest('203.0.113.9')).photo()).saved).toBe(false); // no harm to others
});

test('the guest token', async () => {
  const path = '/api/v1/guest/samples/1/read';
  const bad = [
    null, '', 'nonsense',
    await createAccessToken({ id: 1, role: 'shop', tokenVersion: 0 }, SECRET, 5),
    await createGuestToken('me', 'another-secret-0123456789abcdefgh'),
    await createGuestToken('me', SECRET, -1),
  ];
  for (const token of bad) {
    const headers: Record<string, string> = token === null ? {} : { 'X-Guest-Token': token };
    expect((await app.request('POST', path, { headers })).status).toBe(401);
    const { guest_token } = (await (await app.request('GET', '/api/v1/guest', { headers })).json()) as Json;
    expect((await app.request('POST', path, { headers: { 'X-Guest-Token': guest_token } })).status).toBe(200);
  }
  // And it is no way into an account
  const headers = { Authorization: `Bearer ${(await guest()).headers['X-Guest-Token']}` };
  expect((await app.request('GET', '/api/v1/me', { headers })).status).toBe(401);
});

test('a visitor cannot say that they are somebody else', async () => {
  app.env.GUEST_READS_PER_IP = '2';
  const codes: number[] = [];
  for (const i of times(3)) {
    const { headers } = await guest();
    Object.assign(headers, { 'X-Client-IP': `203.0.113.${i}`, 'X-Forwarded-For': `203.0.113.${i}` });
    codes.push((await app.request('POST', '/api/v1/guest/samples/1/read', { headers })).status);
  }
  expect(codes).toEqual([200, 200, 429]);
});

test('a new day', async () => {
  // The token is made by the real clock, the day by this one
  now = Date.parse('2027-01-15T07:59:00Z');
  const someone = await guest();
  for (const _ of times(5)) await someone.sample();
  expect((await someone.sample(1, 429)).error.details.resets_at).toBe('2027-01-15T08:00:00.000Z');

  now += 60_000;
  expect((await someone.start()).resets_at).toBe('2027-01-16T08:00:00.000Z');
  expect((await someone.sample()).reads_left).toBe(4);
  expect(await app.rows('SELECT DISTINCT day FROM guest_usage')).toEqual([{ day: '2027-01-15' }]); // yesterday is forgotten
});

// What is printed on the three pages of scripts/make_guest_samples.py. The third has a mistake.
test.each([
  [1, '2048', '2026-12-16', '166.5', '14901750', 4, []],
  [2, 'INV-1093', '2026-12-03', '204.8', '0', 4, []],
  [3, 'KC-317', '2026-12-21', '82.03', '0', 3, ['line 2']],
])('the saved reading of sample %i is what the page says', (number, invoice_number, date, total, total_lbp, lines, yellow) => {
  const { photo, reading } = SAMPLES[number]!;
  expect(cleanPhoto(new Uint8Array(photo)).type).toBe('image/png');
  const { values, flags } = parseReading(reading);
  expect(values).toMatchObject({ invoice_number, date, currency: 'USD', total, total_lbp });
  expect([values.lines.length, flags.map((flag) => flag.part)]).toEqual([lines, yellow]);
});

test.each([
  ['203.0.113.7', '203.0.113.7'],
  [' 203.0.113.7 ', '203.0.113.7'],
  ['::ffff:203.0.113.7', '203.0.113.7'],
  ['2001:db8:1:2:aaaa::1', '2001:db8:1:2::/64'],
  ['2001:0DB8:1:2:bbbb::9', '2001:db8:1:2::/64'],
  ['2001:db8:1:3::1', '2001:db8:1:3::/64'],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
  ['2001:db8::1', '2001:db8:0:0::/64'],
  ['::1', '0:0:0:0::/64'],
  ['', 'unknown'],
  ['a'.repeat(5000), 'unknown'],
  ['1.2.3.4]/x[', 'unknown'],
])('the address %s counts as %s', (text, countedAs) => {
  expect(normalIp(text)).toBe(countedAs);
});
