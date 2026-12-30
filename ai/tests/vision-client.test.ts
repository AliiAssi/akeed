import { expect, test } from 'vitest';
import { OpenAICompatibleClient } from '../src/application/services/llm/openai-compatible-client.ts';
import { PROVIDERS, buildVisionClient } from '../src/application/services/llm/providers.ts';
import { ResilientVisionClient, sleep } from '../src/application/services/llm/resilient-client.ts';
import { loadConfig } from '../src/core/config.ts';
import { DailyLimitError, VisionUnavailableError } from '../src/core/errors.ts';

const PHOTO = Buffer.from('data:image/png;base64,YWJj');
const good = () =>
  Response.json({
    model: 'm-1',
    choices: [{ finish_reason: 'stop', message: { content: '{}' } }],
    usage: { prompt_tokens: 5, total_tokens: 9 },
  });
const says = (status: number, text: string, headers = {}) => () => new Response(text, { status, headers });

/** A client that gets these replies, the last one again and again. */
function client(...replies: ((() => Response) | Error)[]) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    const reply = replies.length > 1 ? replies.shift() : replies[0];
    if (!reply || reply instanceof Error) throw reply;
    return reply();
  }) as typeof fetch;
  const options = { provider: 'p', url: 'http://model.test/chat', apiKey: 'secret-key', model: 'm-1', timeoutSeconds: 5 };
  const inner = new OpenAICompatibleClient({ ...options, fetchImpl });
  const waits: number[] = [];
  const patient = new ResilientVisionClient(inner, { sleep: async (seconds) => void waits.push(seconds) });
  return { inner, patient, seen, waits };
}

test('request and reply', async () => {
  const { inner, seen } = client(good);
  expect(await inner.ask('read "this" ١٢٣ $&', PHOTO)).toMatchObject({ text: '{}', model: 'm-1', finish: 'stop', totalTokens: 9 });
  const body = JSON.parse(String(seen[0]?.init.body));
  expect(body.response_format).toEqual({ type: 'json_object' });
  expect(body.messages).toEqual([
    {
      role: 'user',
      content: [
        { type: 'text', text: 'read "this" ١٢٣ $&' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,YWJj' } },
      ],
    },
  ]);
  expect(seen[0]?.init.headers).toMatchObject({ Authorization: 'Bearer secret-key' });
});

test('a model can get its own settings', async () => {
  let sent: Record<string, unknown> = {};
  const fetchImpl = (async (_: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    return good();
  }) as typeof fetch;
  const options = { provider: 'p', url: 'http://model.test/chat', apiKey: 'k', model: 'm-1', timeoutSeconds: 5 };
  await new OpenAICompatibleClient({ ...options, fetchImpl, settings: { reasoning_effort: 'low' } }).ask('p', PHOTO);
  expect(sent).toMatchObject({ model: 'm-1', reasoning_effort: 'low' });
});

test('a passing problem is tried again', async () => {
  const { patient, seen, waits } = client(new TypeError('down'), says(429, 'Please retry in 7.5s'), good);
  expect((await patient.ask('p', PHOTO)).text).toBe('{}');
  expect([seen.length, waits]).toEqual([3, [2, 7.5]]);
});

test.each([
  ['{"choices": [{"message": {"content": null}}]}', 'empty reply'],
  ['{}', 'empty reply'],
  ['null', 'empty reply'],
  ['<html>', 'malformed reply'],
])('the useless reply %s is never returned', async (reply, message) => {
  const { patient, seen } = client(says(200, reply));
  await expect(patient.ask('p', PHOTO)).rejects.toThrow(message);
  expect(seen.length).toBe(4);
});

test('a limit per minute is waited out', async () => {
  const { patient, waits } = client(says(429, 'Please retry in 52.1s.'), good);
  expect((await patient.ask('p', PHOTO)).text).toBe('{}');
  expect(waits).toEqual([52.1]);
});

test('the daily limit is not tried again', async () => {
  const body = 'limit: 20, Generate content requests per day limit exceeded. Please retry in 5h4m8.7s.';
  const { patient, seen } = client(says(429, body));
  await expect(patient.ask('p', PHOTO)).rejects.toBeInstanceOf(DailyLimitError);
  expect(seen.length).toBe(1);
});

test('a very long wait is not worth it', async () => {
  const { patient, seen, waits } = client(says(503, '', { 'Retry-After': '200' }));
  await expect(patient.ask('p', PHOTO)).rejects.toBeInstanceOf(VisionUnavailableError);
  expect([seen.length, waits]).toEqual([1, []]);
});

test('Retry-After can be a date', async () => {
  const { patient, waits } = client(says(503, '', { 'Retry-After': 'Mon, 28 Dec 2026 10:00:00 GMT' }), good);
  await patient.ask('p', PHOTO);
  expect(waits).toEqual([2]);
});

test('the key never appears in an error', async () => {
  const { inner } = client(says(400, 'bad key secret-key'));
  const error = await inner.ask('p', PHOTO).catch((e: VisionUnavailableError) => e);
  expect(error).toMatchObject({ message: 'model error 400: bad key ***', retryable: false });
});

test('a wait ends at once when nobody needs the answer', async () => {
  const stop = new AbortController();
  const waiting = sleep(60, stop.signal);
  stop.abort(new Error('enough'));
  await expect(waiting).rejects.toThrow('enough');
  await expect(sleep(60, stop.signal)).rejects.toThrow('enough');
});

test('every provider can be built, and a missing key is explained', () => {
  const keys = Object.fromEntries(Object.values(PROVIDERS).map(({ key }) => [key, 'k']));
  for (const provider of Object.keys(PROVIDERS)) buildVisionClient(loadConfig(keys), provider, 'm');
  expect(() => buildVisionClient(loadConfig({}), 'openai', 'm')).toThrow('OPENAI_API_KEY');
  expect(() => buildVisionClient(loadConfig({}), 'nope', 'm')).toThrow('Unknown model provider');
});
