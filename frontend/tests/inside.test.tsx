import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import type { Invoice } from '../app/api';
import Home from '../app/inside/home';
import { InsideContext, monthOf, nextOf, queueOf, ShopContext, type InsideState, type ShopState } from '../app/inside/shop';
import { Uploads } from '../app/inside/uploads';
import { LangProvider, type Lang } from '../app/ui/core';

const invoice = (id: number, total: string, currency: string, more: Partial<Invoice> = {}): Invoice => ({
  id, shop_id: 1, status: 'approved', failure: null, flags: [], confirmed: [], possible_duplicate_of: [], has_photo: false, approved_by: 'Samer', approved_at: '2026-12-29T10:00:00Z', created_at: '2026-12-29T09:00:00Z',
  values: { supplier: 'Cedar Lane', invoice_number: '1', date: '2026-12-03', currency, lines: [], subtotal: total, tax: '0', shipping: '0', rounding: '0', total, total_lbp: '0' }, ...more,
});
const person = (role: 'shop' | 'accountant') => ({ user: { id: 1, name: 'Samer', email: 's@example.com', role }, month: '2026-12', uploads: new Uploads(1), clients: {} }) as unknown as InsideState;
const home = (lang: Lang, state: Partial<ShopState>) => renderToStaticMarkup(
  <MemoryRouter><LangProvider value={lang}><InsideContext value={person('shop')}><ShopContext value={{ ...person('shop'), shop: { id: 1, name: 'Corner Gifts' }, scroll: { current: 0 }, ...state } as ShopState}><Home /></ShopContext></InsideContext></LangProvider></MemoryRouter>);

test('an invoice belongs to the month on the paper, or to the day it arrived', () => {
  expect(monthOf(invoice(1, '1', 'USD'))).toBe('2026-12');
  const { values } = invoice(1, '1', 'USD');
  expect(monthOf(invoice(1, '1', 'USD', { values: { ...values, date: '2026-11-30' } }))).toBe('2026-11');
  expect(monthOf(invoice(1, '1', 'USD', { created_at: '2027-01-02T00:00:00Z', values: { ...values, date: null } }))).toBe('2027-01');
});

test('the month adds each currency apart, without losing a cent', () => {
  const page = home('en', { open: [], recorded: [invoice(1, '0.1', 'USD'), invoice(2, '0.2', 'USD'), invoice(3, '99999999999999', 'LBP'), invoice(4, '1', 'LBP')] });
  expect(page).toContain('>$0.30<');
  expect(page).toContain('100,000,000,000,000');
  expect(page).toContain('4 approved');
});

test('what needs somebody is counted in good Arabic', () => {
  const open = (n: number) => home('ar', { recorded: [], open: Array.from({ length: n }, (_, i) => invoice(i, '1', 'USD', { status: 'needs_check' })) });
  expect(open(1)).toContain('>فاتورة تنتظرك<');
  expect(open(2)).toContain('>فاتورتان تنتظرانك<');
  expect(open(5)).toContain('>5 فواتير تنتظرك<');
  expect(open(12)).toContain('>12 فاتورة تنتظرك<');
});

test('the clients of an accountant: who needs them most comes first', () => {
  const client = (id: number, name: string, received: number, approved: number, needs_check = 0) => ({ id, name, received, approved, needs_check, ready: 0, failed: 0, reading: 0 });
  const clients = (list: ReturnType<typeof client>[], lang: Lang = 'en') => renderToStaticMarkup(<MemoryRouter><LangProvider value={lang}><InsideContext value={{ ...person('accountant'), clients: { '2026-12': list } }}><Home /></InsideContext></LangProvider></MemoryRouter>);
  const page = clients([client(1, 'Aley Books', 4, 4), client(2, 'Blue Door', 9, 2, 3), client(3, 'Cedar', 3, 1), client(4, 'Byblos', 3, 1)]);
  expect(page).toContain('11 invoices are open, in 3 shops.');
  expect(['Blue Door', 'Byblos', 'Cedar', 'Aley Books'].map((name) => page.indexOf(name))).toEqual([...['Blue Door', 'Byblos', 'Cedar', 'Aley Books'].map((name) => page.indexOf(name))].sort((a, b) => a - b));
  expect(page).toContain('7 open, 3 to check');
  expect(clients([client(1, 'Cedar', 4, 2), client(2, 'Zaatar', 0, 0)], 'ar')).toContain('فاتورتان مفتوحتان، في محل واحد.');
  expect(clients([client(1, 'Cedar', 4, 4), client(2, 'Zaatar', 0, 0)])).toContain('December is complete.');
  expect(clients([client(1, 'Cedar', 0, 0)])).toContain('Nothing received in December.');
  expect(clients([])).toContain('s@example.com');
});

test('the accountant goes through one month in the order of the dates, and past the end to what was left out', () => {
  const at = (id: number, date: string | null, status: Invoice['status'] = 'needs_check') => { const i = invoice(id, '1', 'USD', { status }); return { ...i, values: { ...i.values, date } }; };
  const queue = queueOf([at(1, '2026-12-20'), at(2, '2026-12-01', 'ready'), at(3, '2026-11-30'), at(4, null), at(5, '2026-12-05', 'reading'), at(6, '2026-12-01', 'failed')], '2026-12');
  expect(queue.map((i) => i.id)).toEqual([4, 2, 6, 1]);
  expect(nextOf(queue, 2)?.id).toBe(6);
  expect(nextOf(queue, 1)?.id).toBe(4);
  expect(nextOf(queue, 99)?.id).toBe(4); // an approved one is open
  expect(nextOf(queue.slice(0, 1), 4)).toBeUndefined();
});
