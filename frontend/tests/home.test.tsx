import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import Home, { meta } from '../app/home/home';
import { SAMPLES } from '../app/home/samples';
import { LangProvider, plus, same, times, type Lang } from '../app/ui/core';

const page = (lang: Lang) => renderToStaticMarkup(<LangProvider value={lang}><Home /></LangProvider>);

/** This is the HTML file that visitors and Google get before any script runs. */
test('the page is complete without scripts', () => {
  const en = page('en'), ar = page('ar');
  expect(en).toContain('Is this a 6 or a 9?</h1>');
  expect(ar).toContain('هذه ٧ أم ٨؟</h1>');
  expect(en).toContain('6 × 4.50 = 27.00</bdi>. It fits.');
  expect(ar).toContain('8 × 3.25 = 26.00</bdi>. الحساب صحيح.');
  for (const step of [1, 2, 3, 4]) expect(en).toContain(`data-at="${step}"`);
  expect(en).toContain('href="/en/privacy/"');
  expect(ar).toContain('href="/en/"');
});

test('the hundred squares show the final test, and name the source of the invoices', () => {
  const file = readFileSync(new URL('../../ai/evaluation/final_results/2026-12-30-gemini-3.8-flash.md', import.meta.url), 'utf8');
  const unmarked = Number(/Wrong number that was not flagged\*\* \| (\d+) of 100/.exec(file)?.[1]), en = page('en'), section = en.slice(en.indexOf('class="h-hundred"'));
  expect(section).toContain(`wrong numbers that it did not mark in ${unmarked} of 100 invoices.`);
  expect(section.match(/ak-dot--missed/g)).toHaveLength(unmarked);
  expect(section.match(/ak-dot--right/g)).toHaveLength(100 - unmarked);
  expect(section).toMatch(/KhalfounMehdi.*CC BY 4\.0/s);
});

test('the Arabic page has no English text, except the names on the paper', () => {
  const text = page('ar').replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ');
  const words = new Set(text.match(/[A-Za-z]{3,}/g));
  const paper = SAMPLES.flatMap((s) => [s.invoice.supplier, ...s.invoice.lines.map((l) => l.name)]).join(' ');
  expect([...words].filter((w) => !paper.includes(w)).sort()).toEqual(['English', 'Excel', 'Google', 'KhalfounMehdi', 'PDF', 'arabic', 'invoices', 'latin', 'synthetic']);
});

test('title and links for both languages', () => {
  const ar = meta({ location: { pathname: '/ar/' } }), en = meta({ location: { pathname: '/en/' } });
  expect(ar[0]).toEqual({ title: expect.stringContaining('أكيد') });
  expect(en).toContainEqual({ tagName: 'link', rel: 'canonical', href: 'https://akeed.pages.dev/en/' });
  expect(en).toContainEqual({ tagName: 'link', rel: 'alternate', hrefLang: 'ar', href: 'https://akeed.pages.dev/ar/' });
});

test('what the story says about sample 3 is true', () => {
  const [soap, floor, towels] = SAMPLES[2].invoice.lines;
  expect(times(floor!.quantity, floor!.price)).toBe('25.5');
  expect(floor!.total).toBe('27.5');
  expect(same(times(soap!.quantity, soap!.price), soap!.total) && same(times(towels!.quantity, towels!.price), towels!.total)).toBe(true);
  expect(plus(SAMPLES[2].invoice.lines.map((l) => l.total))).toBe(SAMPLES[2].invoice.subtotal);
});
