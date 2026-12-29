import { readFileSync, readdirSync } from 'node:fs';
import type { Reading, ReadingAnswer } from '@akeed/shared/reading';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach, expect, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import type { Env } from '../src/core/config.ts';
import type { Prepare } from '../src/core/context.ts';
import worker from '../src/index.ts';
import type { ReadMessage } from '../src/infrastructure/queue/iread-queue.ts';

export const PASSWORD = 'Password#123';
export const SECRET = 'integration-test-secret-0123456789ab';
/** The smallest PNG that ends properly. */
export const PNG = readBase64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');

function readBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

const EASY = {
  supplier: 'مؤسسة النور للتجارة',
  invoice_number: '0417',
  date: '2027-01-14',
  currency: 'USD',
  lines: [
    { description: 'مناديل ورقية', quantity: 12, unit_price: 1.5, discount: 0, line_total: 18 },
    { description: 'صابون سائل', quantity: 6, unit_price: 2.75, discount: 0, line_total: 16.5 },
  ],
  subtotal: 34.5,
  tax: 3.8,
  shipping: 0,
  rounding: 0,
  total: 38.3,
  total_lbp: 0,
};
type Values = Reading['invoice'];
export const reading = (changes: Partial<Values> = {}): Values => structuredClone({ ...EASY, ...changes });

/** The AI service, played by the test. */
export class FakeAI {
  answer = reading();
  flags: Reading['flags'] = {};
  other: Reading['other_values'] = {};
  warnings: ReadingAnswer['warnings'] = [];
  /** Another answer for some reads: "daily_limit", or an error to throw. */
  failure: 'bad_file' | 'daily_limit' | 'unusable_reply' | 'vision_unavailable' | Error | null = null;
  during: (() => Promise<unknown>) | null = null;
  readonly seen: Uint8Array[] = [];
  seconds: number | undefined;

  async read(photo: Uint8Array, seconds?: number): Promise<ReadingAnswer> {
    this.seen.push(photo);
    this.seconds = seconds;
    await this.during?.();
    if (this.failure instanceof Error) throw this.failure;
    const { warnings } = this;
    if (this.failure) return { ok: false, code: this.failure, message: 'no', warnings };
    const reading = { invoice: this.answer, flags: this.flags, other_values: this.other, model: 'fake', seconds: 1, tokens: 2 };
    return { ok: true, reading: structuredClone(reading), warnings };
  }
}

export type Json = Record<string, any>;

/** The whole app on a real local D1 and R2, with an AI service and a queue that we play. */
export class TestApp {
  ai = new FakeAI();
  env!: Env;
  queued: ReadMessage[] = [];
  queueIsDown = false;
  prepare: Prepare = () => {};
  private readonly app = createApp((container) => this.prepare(container));

  async request(method: string, path: string, options: { json?: unknown; file?: Uint8Array; headers?: Record<string, string> } = {}): Promise<Response> {
    const headers = new Headers(options.headers);
    let body: BodyInit | null = null;
    if (options.json !== undefined) {
      body = JSON.stringify(options.json);
      headers.set('Content-Type', 'application/json');
    }
    if (options.file) {
      const form = new FormData();
      form.set('file', new File([options.file as Uint8Array<ArrayBuffer>], 'photo.png'));
      body = form as unknown as BodyInit;
    }
    const later: Promise<unknown>[] = [];
    const context = { waitUntil: (work: Promise<unknown>) => later.push(work), passThroughOnException() {} };
    const request = new Request(`http://test${path}`, { method, headers, body });
    const response = await this.app.fetch(request as never, this.env, context as never);
    await Promise.all(later);
    return response as unknown as Response;
  }

  /** What Cloudflare does: gives our own Worker one invoice after the other. */
  async drain(): Promise<void> {
    for (let body = this.queued.shift(); body; body = this.queued.shift()) {
      const message = { id: 'm', body, retry: () => { throw new Error('the queue would try again'); } };
      await worker.queue({ messages: [message] } as never, this.env);
    }
  }

  async rows<T = Json>(sql: string): Promise<T[]> {
    return (await this.env.DB.prepare(sql).all<T>()).results;
  }

  async photosInR2(): Promise<number> {
    return (await this.env.PHOTOS.list()).objects.length;
  }

  async signUp(name: string, role = 'shop', shop_name = 'دكان الحي'): Promise<Person> {
    const json = { email: `${name}@it.test`, password: PASSWORD, name, role, ...(role === 'shop' && { shop_name }) };
    const response = await this.request('POST', '/api/v1/auth/register', { json });
    expect(response.status, await response.clone().text()).toBe(201);
    return this.person((await response.json()) as Json);
  }

  async person(token: Json): Promise<Person> {
    const someone = new Person(this, token);
    const shops = await someone.call('GET', '/shops?month=2027-01');
    someone.shop = shops[0]?.id ?? 0;
    return someone;
  }
}

/** Someone signed in, with the calls they make. */
export class Person {
  shop = 0;
  readonly id: number;
  readonly email: string;
  private readonly headers: Record<string, string>;

  constructor(private readonly app: TestApp, token: Json) {
    this.id = token.user.id;
    this.email = token.user.email;
    this.headers = { Authorization: `Bearer ${token.access_token}` };
  }

  send(method: string, path: string, options: { json?: unknown; file?: Uint8Array; headers?: Record<string, string> } = {}): Promise<Response> {
    return this.app.request(method, `/api/v1${path}`, { ...options, headers: { ...options.headers, ...this.headers } });
  }

  async call(method: string, path: string, status = 200, options: { json?: unknown; file?: Uint8Array } = {}): Promise<any> {
    const response = await this.send(method, path, options);
    expect(response.status, `${method} ${path}: ${await response.clone().text()}`).toBe(status);
    return status === 204 ? null : response.json();
  }

  /** Uploads and lets the AI read it. The answer is what the person saw before that. */
  async upload(options: { shop?: number; file?: Uint8Array; status?: number } = {}): Promise<Json> {
    const path = `/shops/${options.shop ?? this.shop}/invoices`;
    const uploaded = await this.call('POST', path, options.status ?? 201, { file: options.file ?? PNG });
    await this.app.drain();
    return uploaded;
  }

  /** The same, and then the invoice as it is after the reading. */
  async uploaded(): Promise<Json> {
    return this.call('GET', `/invoices/${(await this.upload()).id}`);
  }
}

function migrations(): string[] {
  const folder = new URL('../migrations/', import.meta.url);
  return readdirSync(folder)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .flatMap((file) => readFileSync(new URL(file, folder), 'utf8').replace(/--.*$/gm, '').split(';'))
    .map((sql) => sql.trim())
    .filter(Boolean);
}

/** One local Cloudflare for the file, emptied before each test. */
export function setup(): TestApp {
  const app = new TestApp();
  let cloudflare: Miniflare;
  let settings: Env;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});

  beforeAll(async () => {
    const modules = { 'index.js': { type: 'esm', contents: 'export default {}' } } as const;
    cloudflare = new Miniflare({
      workers: [
        {
          config: {
            name: 'test',
            compatibilityDate: '2026-12-01',
            manifest: { mainModule: 'index.js', modules },
            env: { DB: { type: 'd1', id: 'test' }, PHOTOS: { type: 'r2', name: 'test' } },
          },
        },
      ],
    });
    const DB = (await cloudflare.getD1Database('DB')) as unknown as D1Database;
    await DB.batch(migrations().map((sql) => DB.prepare(sql)));
    settings = {
      DB,
      PHOTOS: (await cloudflare.getR2Bucket('PHOTOS')) as unknown as R2Bucket,
      READS: { send: async (message: ReadMessage) => {
        if (app.queueIsDown) throw new Error('Queue is over its limit');
        app.queued.push(message);
      } } as never,
      AI: { read: (photo, seconds) => app.ai.read(photo, seconds) },
      JWT_SECRET: SECRET,
      PASSWORD_PEPPER: 'integration-test-pepper-0123456789ab',
      PASSWORD_ROUNDS: '10',
      GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
    };
  });

  beforeEach(async () => {
    Object.assign(app, { env: { ...settings }, ai: new FakeAI(), queued: [], queueIsDown: false, prepare: () => {} });
    const tables = ['alerts', 'guest_usage', 'invoices', 'shop_accountants', 'shops', 'login_attempts', 'users'];
    await app.env.DB.batch(tables.map((table) => app.env.DB.prepare(`DELETE FROM ${table}`)));
    for (const { key } of (await app.env.PHOTOS.list()).objects) await app.env.PHOTOS.delete(key);
  });

  afterAll(() => cloudflare.dispose());
  return app;
}

export const statuses = (answers: Response[]) => answers.map((answer) => answer.status).sort();
export const times = (count: number) => Array.from({ length: count }, (_, i) => i);
