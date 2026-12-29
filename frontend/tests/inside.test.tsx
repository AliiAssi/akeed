import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import type { Invoice } from '../app/api';
import Home from '../app/inside/home';
import { monthOf, ShopContext, type ShopState } from '../app/inside/shop';
import { LangProvider, type Lang } from '../app/ui/core';

const invoice = (id: number, total: string, currency: string, more: Partial<Invoice> = {}): Invoice => ({
  id, shop_id: 1, status: 'approved', failure: null, flags: [], confirmed: [], possible_duplicate_of: [], has_photo: false, approved_by: 'Samer', approved_at: '2026-12-29T10:00:00Z', created_at: '2026-12-29T09:00:00Z',
  values: { supplier: 'Cedar Lane', invoice_number: '1', date: '2026-12-03', currency, lines: [], subtotal: total, tax: '0', shipping: '0', rounding: '0', total, total_lbp: '0' }, ...more,
});
const home = (lang: Lang, state: Partial<ShopState>) => renderToStaticMarkup(
  <MemoryRouter><LangProvider value={lang}><ShopContext value={{ shop: { id: 1, name: 'Corner Gifts' }, user: { name: 'Samer', email: 's@example.com' }, month: '2026-12', scroll: { current: 0 }, ...state } as ShopState}><Home /></ShopContext></LangProvider></MemoryRouter>);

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
