import { generateKeyPairSync } from 'node:crypto';
import { createLogger } from '@akeed/shared/logging';
import { sign } from 'hono/jwt';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { GoogleVerifier } from '../src/application/services/google-verifier.ts';
import { AuthError } from '../src/core/exceptions.ts';
import { type Json, PASSWORD, setup, times } from './helpers.ts';

const SHOP = { role: 'shop', shop_name: 'دكان الحي' };

describe('the button', () => {
  const app = setup();

  /** Google, played by the test: the token "g-1:ali@it.test" is that person. */
  beforeEach(() => {
    app.prepare = (container) =>
      container.singleton('googleVerifier', () => ({
        async verify(token) {
          const [sub = '', email] = token.split(':');
          if (!email) throw new AuthError('This Google sign-in is not valid');
          return { sub, email, name: 'Ali' };
        },
      }));
  });

  const click = (id_token: string, more = {}) =>
    app.request('POST', '/api/v1/auth/google', { json: { id_token, ...more } });

  async function google(id_token: string, status = 200, more = {}): Promise<Json> {
    const response = await click(id_token, more);
    expect(response.status, await response.clone().text()).toBe(status);
    return (await response.json()) as Json;
  }

  test('the first time it asks what the person is', async () => {
    const { error } = await google('g-1:ali@it.test', 409);
    expect(error).toMatchObject({ code: 'signup_needed', details: { email: 'ali@it.test', name: 'Ali' } });
    await google('g-1:ali@it.test', 422, { role: 'shop' }); // a shop without a name

    const ali = await app.person(await google('g-1:ali@it.test', 200, SHOP));
    expect(await ali.call('GET', '/shops?month=2027-01')).toMatchObject([{ name: 'دكان الحي' }]);
  });

  test('after that it signs in', async () => {
    const first = await google('g-1:ali@it.test', 200, { role: 'accountant' });
    // Even if the email at Google changed, and a role sent again changes nothing
    const again = await google('g-1:new@it.test', 200, SHOP);
    expect([again.user, again.password_removed]).toEqual([first.user, false]);
    expect(await (await app.person(again)).call('GET', '/shops?month=2027-01')).toEqual([]);
  });

  test('a Google account has no password', async () => {
    await google('g-1:ali@it.test', 200, { role: 'accountant' });
    const email = 'ali@it.test';
    for (const password of ['None', 'null', PASSWORD]) {
      expect((await app.request('POST', '/api/v1/auth/login', { json: { email, password } })).status).toBe(401);
    }
    const json = { email, password: PASSWORD, name: 'x', role: 'accountant' };
    expect((await app.request('POST', '/api/v1/auth/register', { json })).status).toBe(409);
  });

  test('the owner of the email takes the account back', async () => {
    // Somebody registered Ali's email with a password and let their own accountant in
    const [thief, spy] = [await app.signUp('ali'), await app.signUp('spy', 'accountant')];
    await thief.call('POST', `/shops/${thief.shop}/accountants`, 201, { json: { email: spy.email } });
    const at = `/invoices/${(await thief.upload()).id}`;
    await spy.call('GET', at);

    const token = await google('g-1:ali@it.test');
    expect([token.password_removed, token.user.id]).toEqual([true, thief.id]);
    expect((await (await app.person(token)).call('GET', at)).total).toBe('38.3');

    await thief.call('GET', '/me', 401); // the sign-in made before
    await thief.call('GET', at, 401);
    await spy.call('GET', at, 404);
    const json = { email: thief.email, password: PASSWORD };
    expect((await app.request('POST', '/api/v1/auth/login', { json })).status).toBe(401);
    expect((await google('g-1:ali@it.test')).password_removed).toBe(false);
  });

  test('an accountant who moves to Google keeps the shops', async () => {
    const [ali, rana] = [await app.signUp('ali'), await app.signUp('rana', 'accountant')];
    await ali.call('POST', `/shops/${ali.shop}/accountants`, 201, { json: { email: rana.email } });
    const moved = await app.person(await google('g-2:rana@it.test'));
    expect(await moved.call('GET', '/shops?month=2027-01')).toHaveLength(1);
  });

  test('one email is one Google account', async () => {
    await google('g-1:ali@it.test', 200, { role: 'accountant' });
    expect((await google('g-9:ali@it.test', 409)).error.code).toBe('conflict');
  });

  test.each(['a new account', 'an account with a password'])('a double click: %s', async (kind) => {
    if (kind !== 'a new account') await app.signUp('ali');
    const answers = await Promise.all(times(4).map(() => click('g-1:ali@it.test', SHOP)));
    const codes = answers.map((answer) => answer.status);
    expect(codes).toContain(200);
    expect(codes.every((code) => [200, 409].includes(code))).toBe(true);
    // Whichever click won, its sign-in still works
    for (const answer of answers.filter(({ status }) => status === 200)) {
      await app.person((await answer.json()) as Json);
    }
    const ali = await app.person(await google('g-1:ali@it.test'));
    expect(await ali.call('GET', '/shops?month=2027-01')).toHaveLength(1);
  });

  test('a bad token', async () => {
    expect((await google('nonsense', 401)).error.code).toBe('unauthorized');
  });

  test('the sign-in page learns the client ID', async () => {
    const config = async () => (await app.request('GET', '/api/v1/auth/config')).json();
    expect(await config()).toEqual({ google_client_id: 'test.apps.googleusercontent.com' });
    app.env.GOOGLE_CLIENT_ID = '';
    expect(await config()).toEqual({ google_client_id: null });
  });
});

describe('the token', () => {
  const CLIENT = 'akeed.apps.googleusercontent.com';
  const pair = (kid: string) => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const more = { kid, alg: 'RS256' };
    return { open: { ...publicKey.export({ format: 'jwk' }), ...more, use: 'sig' }, secret: { ...privateKey.export({ format: 'jwk' }), ...more } };
  };
  const [google, stranger] = [pair('k1'), pair('k1')];
  const now = () => Math.floor(Date.now() / 1000);

  const token = (changes: Json = {}, key: unknown = google.secret, algorithm: 'RS256' | 'HS256' = 'RS256') => {
    const claims = {
      iss: 'https://accounts.google.com', aud: CLIENT, sub: 'g-1', email: 'Ali@Gmail.com', email_verified: true, name: 'Ali',
      iat: now(), nbf: now(), exp: now() + 3600, ...changes,
    };
    const present = Object.fromEntries(Object.entries(claims).filter(([, value]) => value !== undefined));
    return sign(present, key as never, algorithm);
  };

  const answers = (keys: unknown = [google.open], status = 200) =>
    vi.fn(async () => Response.json({ keys }, { status })) as never as typeof fetch;
  const verifier = (fetchImpl = answers(), client = CLIENT) => new GoogleVerifier(client, createLogger(), fetchImpl);

  // The keys are kept for an hour, so each test starts two hours after the one before.
  let hours = 0;
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.now() + 7_200_000 * ++hours, toFake: ['Date'] });
    return () => vi.useRealTimers();
  });

  test('a real sign-in', async () => {
    expect(await verifier().verify(await token())).toEqual({ sub: 'g-1', email: 'ali@gmail.com', name: 'Ali' });
    expect((await verifier().verify(await token({ name: undefined }))).name).toBe('ali');
    expect((await verifier().verify(await token({ iss: 'accounts.google.com' }))).sub).toBe('g-1');
    // Google's clock is a little ahead of ours
    expect((await verifier().verify(await token({ iat: now() + 5, nbf: now() + 5 }))).sub).toBe('g-1');
  });

  test('anything else is refused', async () => {
    const [head, body] = (await token()).split('.');
    const none = btoa(JSON.stringify({ alg: 'none', kid: 'k1' })).replaceAll('=', '');
    const bad = [
      await token({}, stranger.secret), // not signed by Google
      await token({ aud: 'another-app.apps.googleusercontent.com' }),
      await token({ aud: undefined }),
      await token({ iss: 'https://evil.test' }),
      await token({ iss: 'https://accounts.google.com.evil.test' }),
      await token({ iss: undefined }),
      await token({ exp: now() - 60 }),
      await token({ exp: undefined }),
      await token({ sub: undefined }),
      await token({ sub: '' }),
      await token({ email: undefined }),
      await token({ email_verified: false }),
      await token({ email_verified: undefined }),
      await token({}, 'a-shared-secret-of-enough-length-1234', 'HS256'),
      `${none}.${body}.`,
      `${head}.${body}.`,
      'not a token',
    ];
    for (const [i, one] of bad.entries()) await expect(verifier().verify(one), `token ${i}`).rejects.toThrow(AuthError);
  });

  test('its keys are fetched once an hour', async () => {
    const fetchImpl = answers();
    for (const _ of times(3)) await verifier(fetchImpl).verify(await token());
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith('https://www.googleapis.com/oauth2/v3/certs', expect.anything());
    vi.setSystemTime(Date.now() + 3_600_001);
    await verifier(fetchImpl).verify(await token());
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  test("Google down, or not set up, is not the person's fault", async () => {
    const unavailable = expect.objectContaining({ status: 503, code: 'google_unavailable' });
    await expect(verifier(answers([], 500)).verify(await token())).rejects.toEqual(unavailable);
    const down = vi.fn(async () => { throw new Error('down'); }) as never;
    await expect(verifier(down).verify(await token())).rejects.toEqual(unavailable);
    await expect(verifier(answers(), '').verify(await token())).rejects.toThrow('GOOGLE_CLIENT_ID');
    await expect(verifier(answers([])).verify(await token())).rejects.toThrow(AuthError); // no such key
  });
});
