import type { Flag, InvoiceState } from '@akeed/shared/checks';
import type { Values } from './invoice/ask';
import { leave, session } from './session';

const API = `${import.meta.env.DEV ? 'http://localhost:8787' : 'https://akeed-api.ticket-checker-backend.workers.dev'}/api/v1`;

/** `code` is ours, from the answer { error: { code, message, details } }. The page has its own words for each. */
export class ApiError extends Error {
  constructor(readonly code: string, readonly details?: unknown) { super(code); }
}

async function ask(path: string, init: RequestInit = {}): Promise<Response> {
  let answer: Response;
  try { answer = await fetch(API + path, init); } catch (e) {
    const name = (e as Error).name;
    throw new ApiError(name === 'AbortError' ? 'cancelled' : name === 'TimeoutError' ? 'too_long' : 'no_connection');
  }
  if (answer.ok) return answer;
  throw problemIn(await answer.json().catch(() => null));
}
const problemIn = (body: { error?: { code?: string; details?: unknown } } | null) => new ApiError(body?.error?.code ?? 'internal_error', body?.error?.details);
const json = (answer: Response) => answer.json().catch(() => { throw new ApiError('internal_error'); });
const call = async <T>(path: string, init?: RequestInit): Promise<T> => json(await ask(path, init));

// ---------------------------------------------------------------- accounts

export type Role = 'shop' | 'accountant';
export interface User { id: number; email: string; name: string; role: Role; created_at: string }
export interface SignedIn { access_token: string; expires_in: number; user: User; /** The account now opens with Google only. */ password_removed: boolean }
export interface NewAccount { email: string; password: string; name: string; role: Role; shop_name?: string }
export interface Shop { id: number; name: string }
/** A shop with one month, for its accountant. */
export interface Client extends Shop { received: number; approved: number; ready: number; needs_check: number; failed: number; reading: number }

const wait = () => AbortSignal.timeout(20_000);
const post = <T>(path: string, body: unknown) => call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: wait() });

export const signIn = (email: string, password: string) => post<SignedIn>('/auth/login', { email, password });
export const signUp = (account: NewAccount) => post<SignedIn>('/auth/register', account);
/** A person we do not know yet: ApiError "signup_needed". Then again, with the role. */
export const signInWithGoogle = (id_token: string, role?: Role, shop_name?: string) => post<SignedIn>('/auth/google', { id_token, role, shop_name });
/** null: Google sign-in is off. */
export const googleClientId = () => call<{ google_client_id: string | null }>('/auth/config', { signal: wait() }).then((c) => c.google_client_id);

// ---------------------------------------------------------------- invoices

export type InvoiceStatus = 'reading' | 'failed' | 'needs_check' | 'ready' | 'approved';
export interface Invoice extends InvoiceState {
  id: number; shop_id: number; status: InvoiceStatus; failure: string | null; possible_duplicate_of: number[];
  has_photo: boolean; approved_by: string | null; approved_at: string | null; created_at: string;
}
type Flat = Omit<Invoice, 'values'> & Values;
/** `confirm`: "yes, this is what the paper says". */
export type Edit = Partial<Values> & { confirm?: string[]; not_duplicate_of?: number[] };

const key = () => `Bearer ${session()?.token}`;
/** As the person who is signed in. When the sign-in has ended, the page goes back to "Sign in". */
async function mine(path: string, init: RequestInit = {}): Promise<Response> {
  try { return await ask(path, { signal: wait(), ...init, headers: { ...init.headers, Authorization: key() } }); } catch (e) { throw stillIn(e as ApiError); }
}
const stillIn = (e: ApiError) => { if (e.code === 'unauthorized') leave(true); return e; };
const toInvoice = ({ supplier, invoice_number, date, currency, lines, subtotal, tax, shipping, rounding, total, total_lbp, ...rest }: Flat): Invoice =>
  ({ ...rest, values: { supplier, invoice_number, date, currency, lines, subtotal, tax, shipping, rounding, total, total_lbp } });
const one = async (answer: Promise<Response>) => toInvoice((await json(await answer)) as Flat);

/** The shops this person may see. */
export const listShops = async (month: string): Promise<Client[]> => json(await mine(`/shops?month=${month}`));
export const listAccountants = async (shop: number): Promise<User[]> => json(await mine(`/shops/${shop}/accountants`));
/** "not_found": no accountant uses this email. */
export const addAccountant = async (shop: number, email: string): Promise<User> => json(await mine(`/shops/${shop}/accountants`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }));
export const removeAccountant = async (shop: number, id: number) => { await mine(`/shops/${shop}/accountants/${id}`, { method: 'DELETE' }); };
/** All of them: a page of the API has 200 at most. */
export async function listInvoices(shop: number, which: { status: InvoiceStatus[]; month?: string }): Promise<Invoice[]> {
  const search = new URLSearchParams({ page_size: '200', status: which.status.join(), ...(which.month && { month: which.month }) }), all: Invoice[] = [];
  for (let page = 1; ; page++) {
    const { items, total } = (await json(await mine(`/shops/${shop}/invoices?${search}&page=${page}`))) as { items: Flat[]; total: number };
    all.push(...items.map(toInvoice));
    if (!items.length || all.length >= total) return all;
  }
}
export interface ExportRow {
  id: number; date: string | null; supplier: string | null; invoice_number: string | null; currency: string | null; checked_by: string | null;
  subtotal: string | null; tax: string | null; shipping_and_rounding: string | null; total: string | null; total_lbp: string | null;
}
/** The approved invoices of a month, for Excel. `totals`: one for each currency. */
export interface MonthExport { shop: string; month: string; rows: ExportRow[]; totals: (Pick<ExportRow, 'subtotal' | 'tax' | 'shipping_and_rounding' | 'total' | 'total_lbp'> & { currency: string })[] }
export const exportMonth = async (shop: number, month: string): Promise<MonthExport> => json(await mine(`/shops/${shop}/export?month=${month}`));
export const getInvoice = (id: number) => one(mine(`/invoices/${id}`));
export const editInvoice = (id: number, edit: Edit) => one(mine(`/invoices/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(edit) }));
export const tellInvoice = (id: number, what: 'approve' | 'reopen' | 'read-again') => one(mine(`/invoices/${id}/${what}`, { method: 'POST' }));
export const deleteInvoice = async (id: number) => { await mine(`/invoices/${id}`, { method: 'DELETE' }); };
export const getPhoto = async (id: number) => (await mine(`/invoices/${id}/photo`, { signal: AbortSignal.timeout(60_000) })).blob();
export const deletePhoto = (id: number) => one(mine(`/invoices/${id}/photo`, { method: 'DELETE' }));

/** With XMLHttpRequest, because fetch cannot say how much is sent. The same `id` twice is the same invoice. */
export const sendPhoto = (shop: number, id: string, file: Blob, onPart: (percent: number) => void) => new Promise<Invoice>((done, fail) => {
  const request = new XMLHttpRequest(), form = new FormData();
  form.append('file', file, 'invoice.jpg');
  request.open('POST', `${API}/shops/${shop}/invoices`);
  request.setRequestHeader('Authorization', key());
  request.setRequestHeader('Idempotency-Key', id);
  request.responseType = 'json';
  request.timeout = 180_000;
  request.upload.onprogress = (e) => { if (e.lengthComputable) onPart(Math.round((e.loaded / e.total) * 100)); };
  request.onload = () => (request.status === 201 && request.response ? done(toInvoice(request.response)) : fail(stillIn(problemIn(request.response))));
  request.onerror = () => fail(new ApiError('no_connection'));
  request.ontimeout = () => fail(new ApiError('too_long'));
  request.send(form);
});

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
