import { expect, test } from 'vitest';
import { type Json, PASSWORD, setup, statuses, times } from './helpers.ts';

const app = setup();
const NEW = { email: 'New@IT.test', password: PASSWORD, name: 'New', role: 'accountant' };
const post = (path: string, json: unknown) => app.request('POST', `/api/v1/auth/${path}`, { json });
const login = (email: string, password: string) => post('login', { email, password });

test('register, login and me', async () => {
  expect((await post('register', NEW)).status).toBe(201);
  const { access_token, expires_in } = (await (await login(' new@IT.test ', PASSWORD)).json()) as Json;
  expect(expires_in).toBe(30 * 24 * 3600);
  const me = await app.request('GET', '/api/v1/me', { headers: { Authorization: `Bearer ${access_token}` } });
  const text = await me.text();
  expect(JSON.parse(text)).toMatchObject({ email: 'new@it.test', role: 'accountant', name: 'New' });
  expect(text).not.toMatch(/password|token/);
});

test('a wrong password and an unknown email look the same', async () => {
  await post('register', NEW);
  const answers = [await login('new@it.test', 'wrong-one'), await login('nobody@it.test', 'wrong-one')];
  expect(statuses(answers)).toEqual([401, 401]);
  expect(await answers[0]?.json()).toEqual(await answers[1]?.json());
});

test('after ten wrong passwords one must wait', async () => {
  await post('register', NEW);
  for (const _ of times(9)) await login(NEW.email, 'wrong-one');
  expect((await login(NEW.email, PASSWORD)).status).toBe(200); // and this starts the count again
  for (const _ of times(10)) expect((await login(NEW.email, 'wrong-one')).status).toBe(401);
  const refused = await login(NEW.email, PASSWORD);
  expect([refused.status, ((await refused.json()) as Json).error.code]).toEqual([429, 'too_many_attempts']);
  expect((await login('other@it.test', PASSWORD)).status).toBe(401); // nobody else waits

  await app.rows("UPDATE login_attempts SET since = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 minutes')");
  expect((await login(NEW.email, PASSWORD)).status).toBe(200);
});

test('many guesses at the same moment are all counted', async () => {
  await Promise.all(times(12).map(() => login(NEW.email, 'wrong-one')));
  expect(await app.rows('SELECT failures FROM login_attempts')).toEqual([{ failures: 12 }]);
});

test('a password still works after the rounds are raised', async () => {
  await post('register', NEW);
  app.env.PASSWORD_ROUNDS = '20';
  expect((await login(NEW.email, PASSWORD)).status).toBe(200);
  const [user] = await app.rows('SELECT password_hash FROM users');
  expect(user?.password_hash).toMatch(/^pbkdf2-sha256\$10\$/);
  expect(user?.password_hash).not.toContain(PASSWORD);
});

test('one account per email, even at the same moment', async () => {
  const shop = { ...NEW, role: 'shop', shop_name: 'دكان الحي' };
  expect(statuses(await Promise.all(times(3).map(() => post('register', shop))))).toEqual([201, 409, 409]);
  expect(await app.rows('SELECT count(*) AS n FROM shops')).toEqual([{ n: 1 }]);
  // An accountant's email cannot get a shop by trying to register again
  await post('register', { ...NEW, email: 'rana@it.test' });
  await post('register', { ...shop, email: 'rana@it.test' });
  expect(await app.rows('SELECT count(*) AS n FROM shops')).toEqual([{ n: 1 }]);
});

test.each([
  { password: 'abc#1' },
  { password: 'كلمة'.repeat(51) },
  { email: 'not-an-email' },
  { role: 'admin' },
  { role: 'shop' }, // without a shop name
  { name: '   ' },
])('bad registration: %o', async (change) => {
  const response = await post('register', { ...NEW, ...change });
  const text = await response.text();
  expect([response.status, JSON.parse(text).error.code]).toEqual([422, 'validation_error']);
  expect(text).not.toContain({ ...NEW, ...change }.password);
});

test('a body that is no JSON', async () => {
  expect((await app.request('POST', '/api/v1/auth/login')).status).toBe(422);
});

test('everything needs a sign-in', async () => {
  const paths = [
    'GET /me', 'GET /shops', 'GET /shops/1/accountants', 'POST /shops/1/accountants',
    'DELETE /shops/1/accountants/1', 'GET /shops/1/export', 'GET /shops/1/invoices', 'POST /shops/1/invoices',
    'GET /invoices/1', 'PATCH /invoices/1', 'DELETE /invoices/1', 'POST /invoices/1/approve',
    'POST /invoices/1/reopen', 'POST /invoices/1/read-again', 'GET /invoices/1/photo',
    'DELETE /invoices/1/photo', 'GET /something/new',
  ];
  for (const line of paths) {
    const [method = '', path] = line.split(' ');
    for (const headers of [{}, { Authorization: 'Bearer nonsense' }] as Record<string, string>[]) {
      const response = await app.request(method, `/api/v1${path}`, { headers });
      expect([line, response.status, response.headers.get('WWW-Authenticate')]).toEqual([line, 401, 'Bearer']);
    }
  }
});

test('health', async () => {
  const health = async () => (await app.request('GET', '/healthz')).json();
  expect(await health()).toEqual({ status: 'ok', database: 'ok' });
  app.env = { ...app.env, DB: { prepare: () => ({ first: () => Promise.reject(new Error('down')) }) } as never };
  expect(await health()).toEqual({ status: 'ok', database: 'unavailable' });
});

test('wrong settings show in the health check, and an error tells no details', async () => {
  app.env.JWT_SECRET = 'short';
  const response = await app.request('GET', '/healthz');
  expect([response.status, await response.json()]).toEqual([
    500, { error: { code: 'internal_error', message: 'Internal server error' } },
  ]);
});

test('a database error never carries the data', async () => {
  // Errors go to the log and to Discord, so no email or amount may be in them
  const broken = app.env.DB.prepare("INSERT INTO users (email, name, role) VALUES (?, 'Ali', 'king')");
  await expect(broken.bind('ali@it.test').run()).rejects.toThrow(/^(?!.*ali@it\.test)/s);
});

test('only our website may call from a browser', async () => {
  const from = async (Origin: string) => {
    const headers = { Origin, 'Access-Control-Request-Method': 'POST' };
    return (await app.request('OPTIONS', '/api/v1/auth/login', { headers })).headers.get('Access-Control-Allow-Origin');
  };
  expect(await from('https://akeed.test')).toBeNull();
  app.env.CORS_ORIGINS = 'http://localhost:5173, https://akeed.test';
  expect([await from('https://akeed.test'), await from('https://evil.test'), await from('')]).toEqual([
    'https://akeed.test', null, null,
  ]);
});

test('our website can read our errors too', async () => {
  app.env.CORS_ORIGINS = 'https://akeed.test';
  const headers = { Origin: 'https://akeed.test' };
  const ask = (method: string, path: string, more = {}) => app.request(method, `/api/v1${path}`, { headers, ...more });
  const answers = [
    await ask('GET', '/me'),
    await ask('GET', '/guest/samples/9/photo'),
    await ask('POST', '/auth/login', { json: {} }),
    await ask('POST', '/guest/read', { file: Buffer.alloc(2_000_000) }),
  ];
  expect(answers.map(({ status }) => status)).toEqual([401, 404, 422, 422]);
  for (const answer of answers) expect(answer.headers.get('Access-Control-Allow-Origin')).toBe('https://akeed.test');
});

test('ids that cannot exist', async () => {
  const ali = await app.signUp('ali');
  for (const id of ['0', '99999999999999999999', '1.5', '-1', 'x', '1%20OR%201=1']) {
    await ali.call('GET', `/invoices/${id}`, 404);
    await ali.call('GET', `/shops/${id}/invoices`, 404);
  }
});

test('a deleted account is signed out', async () => {
  const rana = await app.signUp('rana', 'accountant');
  await app.rows('DELETE FROM users');
  await rana.call('GET', '/shops/1/invoices', 401);
});
