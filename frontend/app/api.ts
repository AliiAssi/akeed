import type { Flag } from '@akeed/shared/checks';
import type { Values } from './invoice/ask';

const API = `${import.meta.env.DEV ? 'http://localhost:8787' : 'https://akeed-api.ticket-checker-backend.workers.dev'}/api/v1`;

/** `code` is ours, from the answer { error: { code, message, details } }. The page has its own words for each. */
export class ApiError extends Error {
  constructor(readonly code: string, readonly details?: unknown) { super(code); }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let answer: Response;
  try { answer = await fetch(API + path, init); } catch (e) {
    const name = (e as Error).name;
    throw new ApiError(name === 'AbortError' ? 'cancelled' : name === 'TimeoutError' ? 'too_long' : 'no_connection');
  }
  const body = await answer.json().catch(() => null);
  if (answer.ok && body) return body as T;
  throw new ApiError(body?.error?.code ?? 'internal_error', body?.error?.details);
}

// ---------------------------------------------------------------- accounts

export type Role = 'shop' | 'accountant';
export interface User { id: number; email: string; name: string; role: Role; created_at: string }
export interface SignedIn { access_token: string; expires_in: number; user: User; /** The account now opens with Google only. */ password_removed: boolean }
export interface NewAccount { email: string; password: string; name: string; role: Role; shop_name?: string }
export interface Shop { id: number; name: string }

const wait = () => AbortSignal.timeout(20_000);
const post = <T>(path: string, body: unknown) => call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: wait() });

export const signIn = (email: string, password: string) => post<SignedIn>('/auth/login', { email, password });
export const signUp = (account: NewAccount) => post<SignedIn>('/auth/register', account);
/** A person we do not know yet: ApiError "signup_needed". Then again, with the role. */
export const signInWithGoogle = (id_token: string, role?: Role, shop_name?: string) => post<SignedIn>('/auth/google', { id_token, role, shop_name });
/** null: Google sign-in is off. */
export const googleClientId = () => call<{ google_client_id: string | null }>('/auth/config', { signal: wait() }).then((c) => c.google_client_id);
/** The shops this person may see, with the counts of a month such as 2027-01. */
export const listShops = (token: string, month: string) => call<Shop[]>(`/shops?month=${month}`, { headers: { Authorization: `Bearer ${token}` }, signal: wait() });

// ---------------------------------------------------------------- guests

export interface GuestStatus { reads_left: number; reads_per_day: number; samples_only: boolean; resets_at: string }
export interface GuestReading { values: Values; flags: Flag[]; saved: boolean; reads_left: number }

const TOKEN = 'akeed-guest';
let token = ''; // for a private window, where nothing can be kept
const kept = () => { try { return localStorage.getItem(TOKEN) ?? token; } catch { return token; } };

export async function guestStatus(): Promise<GuestStatus> {
  const { guest_token, ...status } = await call<GuestStatus & { guest_token: string }>('/guest', { headers: { 'X-Guest-Token': kept() } });
  token = guest_token;
  try { localStorage.setItem(TOKEN, guest_token); } catch { /* private window */ }
  return status;
}

/** Reads a sample (1 to 3) or a photo. The server gives up after 90 seconds, so we wait 100. */
export async function readAsGuest(what: number | Blob, cancel: AbortSignal): Promise<GuestReading> {
  const send = () => {
    const init: RequestInit = { method: 'POST', headers: { 'X-Guest-Token': kept() }, signal: AbortSignal.any([cancel, AbortSignal.timeout(100_000)]) };
    if (typeof what === 'number') return call<Values & Omit<GuestReading, 'values'>>(`/guest/samples/${what}/read`, init);
    const form = new FormData();
    form.append('file', what, 'invoice.jpg');
    return call<Values & Omit<GuestReading, 'values'>>('/guest/read', { ...init, body: form });
  };
  if (!kept()) await guestStatus();
  const { flags, saved, reads_left, ...values } = await send().catch(async (e: ApiError) => {
    if (e.code !== 'unauthorized') throw e;
    await guestStatus(); // the token was too old
    return send();
  });
  return { values, flags, saved, reads_left };
}
