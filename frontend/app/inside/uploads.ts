import { useMemo, useSyncExternalStore } from 'react';
import { sendPhoto, type ApiError, type Invoice } from '../api';
import { PhotoError, preparePhotos, type Photo, type PhotoProblem } from '../photos';

// Photos on their way to Akeed. Each one stays on this device until the API has it, so nothing is lost when
// the internet cuts or the page closes.

/** `key` is also the upload key of the API: the same photo sent twice is one invoice. */
export interface Upload {
  key: string; shop: number; state: 'preparing' | 'waiting' | 'sending' | 'sent' | 'problem'; percent: number;
  photo?: Photo; problem?: PhotoProblem | 'bad_file' | 'not_found'; invoice?: Invoice;
}
interface Kept { key: string; user: number; shop: number; at: number; file: Blob; width: number; height: number }
export interface UploadsNow { list: Upload[]; offline: boolean; /** a PDF had more pages than we take */ cut: boolean }

export const MOST_PAGES = 20;
const AT_ONCE = 2, AGAIN = 30_000;

// ---------------------------------------------------------------- on this device
let opened: Promise<IDBDatabase> | undefined;
const database = () => (opened ??= new Promise((done, fail) => {
  const request = indexedDB.open('akeed', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('photos', { keyPath: 'key' }); };
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
}));
async function photos<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const store = (await database()).transaction('photos', mode).objectStore('photos');
    return await new Promise<T>((done, fail) => { const r = work(store); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
  } catch { return undefined; } // a private window: the photos live as long as the page
}

// ---------------------------------------------------------------- the line
export class Uploads {
  private now: UploadsNow = { list: [], offline: false, cut: false };
  private listeners = new Set<() => void>();
  private preparing: Promise<void> = Promise.resolve();
  private stop = new AbortController();
  /** The open shop puts it in its lists. */
  onSent: (invoice: Invoice, photo: Photo) => void = () => {};
  constructor(private user: number) {}

  subscribe = (on: () => void) => { this.listeners.add(on); return () => { this.listeners.delete(on); }; };
  get = () => this.now;
  private set(change: Partial<UploadsNow>) { this.now = { ...this.now, ...change }; this.listeners.forEach((on) => on()); }
  private change(key: string, change: Partial<Upload>) { this.set({ list: this.now.list.map((u) => (u.key === key ? { ...u, ...change } : u)) }); }

  /** Brings back what was not sent last time, and tries again when the internet is back. Gives a function that stops it. */
  start() {
    const { signal } = (this.stop = new AbortController()), timer = setInterval(() => this.go(), AGAIN);
    addEventListener('online', () => this.go(), { signal });
    addEventListener('offline', () => this.set({ offline: true }), { signal });
    void photos<Kept[]>('readonly', (store) => store.getAll()).then((kept = []) => {
      const known = new Set(this.now.list.map((u) => u.key));
      const mine = kept.filter((k) => k.user === this.user && !known.has(k.key)).sort((a, b) => a.at - b.at);
      this.set({ list: [...mine.map(({ key, shop, file, width, height }): Upload => ({ key, shop, state: 'waiting', percent: 0, photo: { file, width, height, url: URL.createObjectURL(file) } })), ...this.now.list] });
      this.go();
    });
    return () => { this.stop.abort(); clearInterval(timer); };
  }

  add(shop: number, files: File[]) {
    const jobs = files.map((file) => ({ file, key: crypto.randomUUID() }));
    this.set({ cut: false, list: [...this.now.list, ...jobs.map(({ key }): Upload => ({ key, shop, state: 'preparing', percent: 0 }))] });
    // one after the other: a phone has little memory
    for (const { file, key } of jobs) this.preparing = this.preparing.then(() => this.prepare(shop, file, key));
  }
  private async prepare(shop: number, file: File, first: string) {
    let page = 0, last = first;
    try {
      for await (const photo of preparePhotos(file)) {
        if (page === MOST_PAGES) { this.set({ cut: true }); break; }
        const key = page++ ? crypto.randomUUID() : first, { list } = this.now, ready: Upload = { key, shop, state: 'waiting', percent: 0, photo };
        if (key === first) { if (!list.some((u) => u.key === first)) return; this.change(key, ready); }
        else { const at = list.findIndex((u) => u.key === last) + 1; this.set({ list: [...list.slice(0, at), ready, ...list.slice(at)] }); }
        last = key;
        await photos('readwrite', (store) => store.put({ key, user: this.user, shop, at: Date.now(), file: photo.file, width: photo.width, height: photo.height } satisfies Kept));
        this.go();
      }
    } catch (e) {
      const problem = e instanceof PhotoError ? e.problem : 'broken';
      if (page) this.set({ list: [...this.now.list, { key: crypto.randomUUID(), shop, state: 'problem', percent: 0, problem }] });
      else this.change(first, { state: 'problem', problem });
    }
  }

  private go() {
    const { list } = this.now, free = AT_ONCE - list.filter((u) => u.state === 'sending').length;
    if (this.stop.signal.aborted) return;
    const next = list.filter((u) => u.state === 'waiting').slice(0, Math.max(0, free));
    if (next.length && !navigator.onLine) return this.set({ offline: true });
    if (!next.length && this.now.offline && navigator.onLine) this.set({ offline: false });
    for (const upload of next) void this.send(upload);
  }
  private async send({ key, shop, photo }: Upload) {
    this.change(key, { state: 'sending', percent: 0 });
    try {
      const invoice = await sendPhoto(shop, key, photo!.file, (percent) => this.change(key, { percent }));
      await photos('readwrite', (store) => store.delete(key));
      this.change(key, { state: 'sent', invoice });
      if (this.stop.signal.aborted) return;
      if (this.now.offline) this.set({ offline: false });
      this.onSent(invoice, photo!);
      this.go();
    } catch (e) {
      const { code } = e as ApiError;
      if (code === 'bad_file' || code === 'not_found') return this.change(key, { state: 'problem', problem: code });
      this.change(key, { state: 'waiting', percent: 0 }); // the timer tries again
      this.set({ offline: code === 'no_connection' || code === 'too_long' });
    }
  }

  again(key: string) { this.change(key, { state: 'waiting', percent: 0, problem: undefined }); this.go(); }
  remove(key: string) {
    void photos('readwrite', (store) => store.delete(key));
    this.set({ list: this.now.list.filter((u) => u.key !== key) });
  }
  /** What arrived does not have to be shown for ever. */
  tidy() { this.set({ cut: false, list: this.now.list.filter((u) => u.state !== 'sent') }); }
}

/** Those of one shop, or all of them. */
export function useUploads(uploads: Uploads, shop?: number): UploadsNow {
  const now = useSyncExternalStore(uploads.subscribe, uploads.get, uploads.get);
  return useMemo(() => (shop ? { ...now, list: now.list.filter((u) => u.shop === shop) } : now), [now, shop]);
}
