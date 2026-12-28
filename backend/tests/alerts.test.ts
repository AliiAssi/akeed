import type { LogFields, LogLevel } from '@akeed/shared/logging';
import { beforeEach, expect, test, vi } from 'vitest';
import { Alerts } from '../src/core/alerts.ts';
import type { IAlertRepository } from '../src/infrastructure/irepositories/ialert-repository.ts';
import { AlertRepository } from '../src/infrastructure/repositories/alert-repository.ts';
import { type Json, setup, times } from './helpers.ts';

const app = setup();
const WEBHOOK = 'https://discord.test/hook';
let discord: ReturnType<typeof vi.fn>;
let waited: number[];

const ok = () => new Response(null, { status: 204 });
const sent = (): Json[] => discord.mock.calls.map(([, init]) => JSON.parse(init.body).embeds[0]);

beforeEach(() => {
  discord = vi.fn(async () => ok());
  waited = [];
  vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
  return () => vi.useRealTimers();
});

function alerts(more: { alerts?: IAlertRepository; webhookUrl?: string; requestId?: string } = {}): Alerts {
  return new Alerts({
    alerts: new AlertRepository(app.env.DB), webhookUrl: WEBHOOK, environment: 'test',
    fetchImpl: discord as never, sleep: async (seconds) => void waited.push(seconds), ...more,
  });
}

/** Something is logged by one request. */
async function log(level: LogLevel, message: string, fields: LogFields = {}, more = {}): Promise<void> {
  const one = alerts(more);
  one.sink(level, message, fields);
  await one.flush();
}
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

test('the first one is sent at once, and the next ones are counted', async () => {
  for (const invoice of times(4)) await log('error', 'boom', { invoice });
  expect(sent().map(({ title }) => title)).toEqual(['akeed · boom']);
  later(16);
  await log('error', 'boom', { invoice: 9 });
  expect(sent()).toHaveLength(2);
  expect(sent()[1]).toMatchObject({ title: 'akeed · still happening: boom' });
  expect(sent()[1]?.description).toMatch(/^3 more since the last alert[^]*invoice: 9/);
});

test('one that comes back much later is news again', async () => {
  await log('error', 'boom');
  later(60);
  await log('error', 'boom');
  expect(sent().map(({ title }) => title)).toEqual(['akeed · boom', 'akeed · boom']);
});

test('many at the same moment are one message', async () => {
  await Promise.all(times(10).map(() => log('error', 'boom')));
  expect(sent()).toHaveLength(1);
});

test('different problems are different messages, the details do not matter', async () => {
  await log('error', 'boom', { code: 'a', invoice: 1 });
  await log('error', 'boom', { code: 'a', invoice: 2 });
  await log('error', 'boom', { code: 'b', invoice: 1 });
  await log('warn', 'boom', { code: 'a', invoice: 1 });
  await log('error', 'bang', { code: 'a', invoice: 1 });
  expect(sent()).toHaveLength(4);
});

test('only problems, and only with a webhook', async () => {
  await log('info', 'all is well');
  await log('error', 'boom', {}, { webhookUrl: '' });
  expect(discord).not.toHaveBeenCalled();
});

test('it fits into Discord and cannot call anybody', async () => {
  await log('error', 'x'.repeat(500), { problem: '@everyone ``` '.repeat(1000), more: null });
  const [embed] = sent();
  expect(embed?.title.length).toBeLessThanOrEqual(256);
  expect(embed?.description.length).toBeLessThanOrEqual(4096);
  expect(embed?.description.match(/```/g)).toHaveLength(2);
  const [url, init] = discord.mock.calls[0] as [string, RequestInit];
  expect(url).toBe(WEBHOOK);
  expect(JSON.parse(init.body as string).allowed_mentions).toEqual({ parse: [] });
});

test('the request is named if there was one', async () => {
  const names = () => sent().at(-1)?.fields.map((field: Json) => field.name);
  await log('error', 'one', {}, { requestId: '8f-BEY' });
  expect(names()).toEqual(['Level', 'Environment', 'Request']);
  await log('error', 'two');
  expect(names()).toEqual(['Level', 'Environment']);
});

test('it waits when Discord says so', async () => {
  discord.mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '2.5' } }));
  await log('error', 'boom');
  expect([waited, discord.mock.calls.length]).toEqual([[2.5], 2]);
});

test('a broken Discord never breaks a request, and is no alert itself', async () => {
  discord.mockResolvedValueOnce(new Response(null, { status: 500 })).mockRejectedValueOnce(new Error('down'));
  await log('error', 'one');
  await log('error', 'two');
  expect(discord).toHaveBeenCalledTimes(2);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining('an alert could not be sent'));
});

test('when the database is down, one still arrives', async () => {
  const down = { alerts: { count: () => Promise.reject(new Error('down')) } };
  for (const _ of times(3)) await log('error', 'no database', {}, down);
  expect(sent()).toHaveLength(1);
  later(16);
  await log('error', 'no database', {}, down);
  expect(sent()).toHaveLength(2);
});

test('an error in a request and in the queue reaches Discord', async () => {
  vi.stubGlobal('fetch', discord);
  app.env.ALERTS_DISCORD_WEBHOOK_URL = WEBHOOK;
  const ali = await app.signUp('ali');
  app.ai.failure = 'daily_limit';
  app.ai.warnings = [{ message: 'a model did not answer', problem: 'gemini: 500' }];
  await ali.upload();
  await ali.upload({ status: 422, file: Buffer.from('no photo') }); // the person's mistake is no problem of ours
  app.env.DB = { prepare: () => { throw new Error('the disk is full'); } } as never;
  const headers = { 'CF-Ray': '8f-BEY', Authorization: 'Bearer x' };
  expect((await app.request('GET', '/healthz', { headers })).status).toBe(500);
  vi.unstubAllGlobals();

  // Two of them are sent at the same moment, so in any order
  const about = sent().map(({ title, description }) => [title, description]).sort();
  expect(about).toEqual([
    ['akeed · a model did not answer', expect.stringContaining('gemini: 500')],
    ['akeed · an invoice could not be read', expect.stringContaining('code: daily_limit')],
    ['akeed · unhandled error', expect.stringContaining('the disk is full')],
  ]);
});
