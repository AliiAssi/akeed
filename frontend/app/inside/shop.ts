import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError, getPhoto, listInvoices, listShops, type Client, type Invoice, type InvoiceStatus, type Shop, type User } from '../api';
import { useLang } from '../ui/core';
import { Uploads } from './uploads';

// What the pages after signing in share. It lives as long as the person is signed in and the page is open.

export const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
/** By the date on the paper, or the day it arrived while that date is not known. The same rule as in the database. */
export const monthOf = ({ values, created_at }: Invoice) => (values.date ?? created_at).slice(0, 7);
/** What needs somebody, the most urgent first. */
const OPEN: InvoiceStatus[] = ['failed', 'needs_check', 'ready', 'reading'];
const inOrder = (list: Invoice[]) => [...list].sort((a, b) => OPEN.indexOf(a.status) - OPEN.indexOf(b.status) || a.id - b.id);
/** By the date on the paper. What has no date comes first. */
export const byDate = (list: Invoice[]) => [...list].sort((a, b) => (a.values.date ?? '').localeCompare(b.values.date ?? '') || a.id - b.id);
/** What an accountant works through: open and of this month. An answer never changes the order. */
export const queueOf = (open: Invoice[] | undefined, month: string) => byDate((open ?? []).filter((i) => i.status !== 'reading' && monthOf(i) === month));
/** The one after it. After the last one: the first that is left. */
export const nextOf = (queue: Invoice[], id: number): Invoice | undefined => queue.slice(queue.findIndex((i) => i.id === id) + 1).concat(queue).find((i) => i.id !== id);
/** Dollars, then lira, then the others. */
export const byCurrency = (a: string, b: string) => { const place = (c: string) => ['USD', 'LBP'].indexOf(c) + 1 || 9; return place(a) - place(b) || a.localeCompare(b); };
/** The last 12, and the chosen one if it is older or still to come. */
export function lastMonths(chosen: string) {
  const list = Array.from({ length: 12 }, (_, i) => monthBefore(thisMonth(), i));
  return [...new Set([...list, chosen])].sort().reverse();
}
export function monthBefore(month: string, n = 1) {
  const d = new Date(`${month}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
}

// ---------------------------------------------------------------- photos
export interface Picture { url: string; width: number; height: number }
/** A photo needs the sign-in, so it cannot simply be an address in the page. Each one is fetched once. */
class Pictures {
  private kept = new Map<number, Promise<Picture>>();
  get(id: number) {
    const found = this.kept.get(id) ?? this.fetch(id);
    this.keep(id, found);
    return found;
  }
  keep(id: number, picture: Promise<Picture>) {
    this.kept.delete(id);
    this.kept.set(id, picture); // the last one used is the last one to go
    if (this.kept.size > 40) this.drop(this.kept.keys().next().value!);
  }
  drop(id: number) {
    void this.kept.get(id)?.then(({ url }) => URL.revokeObjectURL(url), () => { /* it never came */ });
    this.kept.delete(id);
  }
  clear() { for (const id of [...this.kept.keys()]) this.drop(id); }
  private async fetch(id: number): Promise<Picture> {
    try {
      const url = URL.createObjectURL(await getPhoto(id)), image = Object.assign(new Image(), { src: url });
      await image.decode();
      return { url, width: image.naturalWidth, height: image.naturalHeight };
    } catch (e) { this.kept.delete(id); throw e; }
  }
}

// ---------------------------------------------------------------- the person
const MONTH = 'akeed-month';
const keptMonth = () => { try { return sessionStorage.getItem(MONTH) ?? thisMonth(); } catch { return thisMonth(); } };

export function useInsideState(user: User) {
  // an accountant works on last month for days: it stays when the page is loaded again
  const works = user.role === 'accountant', [month, choose] = useState(() => (works ? keptMonth() : thisMonth())), [uploads] = useState(() => new Uploads(user.id));
  const [clients, setClients] = useState<Record<string, Client[]>>({});
  useEffect(() => uploads.start(), [uploads]);
  const setMonth = (next: string) => { choose(next); if (works) try { sessionStorage.setItem(MONTH, next); } catch { /* private window */ } };
  return { user, month, setMonth, uploads, /** by month */ clients, setClients };
}
export type InsideState = ReturnType<typeof useInsideState>;
export const InsideContext = createContext<InsideState>(null!);
export const useInside = () => useContext(InsideContext);

// ---------------------------------------------------------------- the shop
interface Lists { open?: Invoice[]; months: Record<string, Invoice[]> }

/** `client`: the shop that an accountant opened. Without it: the person's own shop. */
export function useShopState({ user, month, setMonth, uploads }: InsideState, client?: number) {
  const [shop, setShop] = useState<Shop>(), [lists, setLists] = useState<Lists>({ months: {} }), [problem, setProblem] = useState<string>();
  const [approved, setApproved] = useState<Invoice>(), [pictures] = useState(() => new Pictures());
  const turn = useRef(0), changes = useRef(0), since = useRef(new Map<number, number>()), /** how far down the home page was */ scroll = useRef(0);

  /** When we first saw that this invoice is being read. */
  const readingSince = (id: number) => { if (!since.current.has(id)) since.current.set(id, Date.now()); return since.current.get(id)!; };
  const load = async (): Promise<void> => {
    const mine = ++turn.current, before = changes.current;
    try {
      const at = shop ?? (await listShops(month)).find((s) => client === undefined || s.id === client);
      if (!at) throw new ApiError('not_found');
      const [open, recorded] = await Promise.all([listInvoices(at.id, { status: OPEN }), listInvoices(at.id, { status: ['approved'], month })]);
      if (mine !== turn.current) return;
      if (before !== changes.current) return load(); // an invoice changed in the meantime
      open.forEach((i) => i.status === 'reading' && readingSince(i.id));
      setShop(at);
      setLists((l) => ({ open: inOrder(open), months: { ...l.months, [month]: recorded } }));
      setProblem(undefined);
    } catch (e) { if (mine === turn.current) setProblem((e as ApiError).code ?? 'internal_error'); }
  };
  /** An invoice changed here: every list knows it at once. */
  const put = (invoice: Invoice) => {
    changes.current++;
    if (invoice.status === 'reading') readingSince(invoice.id); else since.current.delete(invoice.id);
    setLists(({ open, months }) => {
      const others = (list: Invoice[]) => list.filter((i) => i.id !== invoice.id), at = monthOf(invoice);
      const next = Object.fromEntries(Object.entries(months).map(([m, list]) => [m, others(list)]));
      if (invoice.status !== 'approved') return { open: open && inOrder([...others(open), invoice]), months: next };
      return { open: open && others(open), months: next[at] ? { ...next, [at]: [...next[at], invoice] } : next };
    });
  };
  const drop = (id: number) => {
    changes.current++;
    pictures.drop(id);
    setLists(({ open, months }) => ({ open: open?.filter((i) => i.id !== id), months: Object.fromEntries(Object.entries(months).map(([m, list]) => [m, list.filter((i) => i.id !== id)])) }));
  };
  /** While something is being read. Asks for the short list, and for the rest only when something is done. */
  const askReading = async () => {
    const ids = (list: Invoice[]) => list.map((i) => i.id).sort().join();
    const reading = await listInvoices(shop!.id, { status: ['reading'] });
    if (ids(reading) !== ids((lists.open ?? []).filter((i) => i.status === 'reading'))) await load();
  };
  const find = (id: number) => [...(lists.open ?? []), ...Object.values(lists.months).flat()].find((i) => i.id === id);

  const latestPut = useRef(put);
  latestPut.current = put;
  useEffect(() => {
    uploads.onSent = (invoice, { url, width, height }) => {
      if (client !== undefined && invoice.shop_id !== client) return;
      pictures.keep(invoice.id, Promise.resolve({ url, width, height }));
      latestPut.current(invoice);
    };
    return () => { uploads.onSent = () => {}; pictures.clear(); };
  }, []);

  return { user, client, /** where its pages are: "" or "shops/7/" */ base: client === undefined ? '' : `shops/${client}/`, shop, open: lists.open, recorded: lists.months[month] as Invoice[] | undefined, month, setMonth, problem, load, put, drop, find, askReading, readingSince, pictures, uploads, scroll, /** just now, so it can be undone */ approved, setApproved };
}
export type ShopState = ReturnType<typeof useShopState>;
export const ShopContext = createContext<ShopState | null>(null);
export const useShop = () => useContext(ShopContext)!;

// ---------------------------------------------------------------- small helpers
/** Room for the photo beside the work of an accountant. */
export const WIDE = '(min-width: 1024px)';

/** Moves inside the app without loading the page again: go('add/'). For an accountant: inside the client that is open, and go('/') is all clients. */
export function useGo() {
  const go = useNavigate(), lang = useLang(), base = useContext(ShopContext)?.base ?? '';
  return (to = '', options?: { replace?: boolean; viewTransition?: boolean }) => { void go(`/${lang}/app/${to.startsWith('/') ? to.slice(1) : base + to}`, options); };
}

/** Keeps the lists new while they are on the page. Says if they are. */
export function useFresh({ client, open, month, load, askReading }: ShopState): boolean {
  const { pathname } = useLocation(), atList = (client !== undefined ? /\/shops\/\d+\/?(add\/?)?$/ : /\/app\/(add\/?)?$/).test(pathname);
  useEffect(() => { if (atList || !open) void load(); }, [atList, month]);
  // A phone keeps a page open for days
  useSeen(atList, load);
  usePoll(atList && !!open?.some((i) => i.status === 'reading'), askReading);
  return atList;
}
/** Asks again when the person comes back to the page. */
export function useSeen(on: boolean, ask: () => unknown) {
  useEffect(() => {
    if (!on) return;
    const seen = () => { if (!document.hidden) ask(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  });
}

/** Asks after 3 seconds, then every 4, and every 10 after a minute. Rests while nobody looks at the page. */
export function usePoll(on: boolean, ask: () => Promise<unknown>) {
  const latest = useRef(ask);
  latest.current = ask;
  useEffect(() => {
    if (!on) return;
    const start = Date.now(), stop = new AbortController();
    let timer: ReturnType<typeof setTimeout>, busy = false;
    const run = async () => {
      clearTimeout(timer);
      if (busy) return;
      busy = true;
      await latest.current().catch(() => { /* the next one may work */ });
      busy = false;
      if (!stop.signal.aborted && !document.hidden) timer = setTimeout(run, Date.now() - start > 60_000 ? 10_000 : 4_000);
    };
    timer = setTimeout(run, 3_000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else void run(); }, { signal: stop.signal });
    return () => { stop.abort(); clearTimeout(timer); };
  }, [on]);
}

/** undefined while it loads, null if it does not come. */
export function usePicture(id: number | undefined): Picture | null | undefined {
  const { pictures } = useShop(), [got, set] = useState<{ id: number; picture: Picture | null }>();
  useEffect(() => {
    if (id === undefined) return;
    let here = true;
    pictures.get(id).then((picture) => { if (here) set({ id, picture }); }, () => { if (here) set({ id, picture: null }); });
    return () => { here = false; };
  }, [id]);
  return got?.id === id ? got?.picture : undefined;
}
