import { readFileSync } from 'node:fs';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { Accuracy } from '../app/about/accuracy';
import Privacy from '../app/about/privacy';
import { result } from '../app/about/result';
import Terms from '../app/about/terms';
import Home from '../app/home/home';
import { LangProvider, type Lang } from '../app/ui/core';

const contact = vi.hoisted(() => ({ CONTACT: '' }));
vi.mock('../app/contact', () => contact);
beforeEach(() => { contact.CONTACT = ''; });

const html = (page: ReactNode, lang: Lang = 'en') => renderToStaticMarkup(<LangProvider value={lang}>{page}</LangProvider>);
const words = (page: string) => new Set(page.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replace(/&\w+;/g, ' ').match(/[A-Za-z]{3,}/g));

test('before the final test there are only empty squares', () => {
  const page = html(<Accuracy date={null} unmarked={null} />);
  expect(page.match(/ak-dot--none/g)).toHaveLength(100);
  expect(page).not.toMatch(/ak-dot--(right|missed|marked)/);
  expect(page).toContain('The final test has not been run yet');
});

test('with a result: "n of 100", never a percent, and the source of the invoices', () => {
  const page = html(<Accuracy date="2027-01-05" unmarked={3} />);
  expect(page).toContain('Wrong numbers that Akeed did not mark: In 3 of 100 invoices');
  expect(page.match(/ak-dot--missed/g)).toHaveLength(3);
  expect(page.match(/ak-dot--right/g)).toHaveLength(97);
  expect(page).toContain('5 January 2027');
  expect(page).not.toContain('not been run');
  expect(page.replace(/<[^>]+>/g, '')).not.toContain('%');
  expect(page).toMatch(/KhalfounMehdi.*CC BY 4\.0/s);
});

test('the result on the page is the one of the final test', () => {
  const file = readFileSync(new URL('../../ai/evaluation/final_results/2026-12-30-gemini-3.8-flash.md', import.meta.url), 'utf8');
  expect(file).toContain(`| **Wrong number that was not flagged** | ${result.unmarked} of 100 |`);
  expect(file).toContain(result.date);
});

test('no mistake at all is a result too', () => {
  const page = html(<Accuracy date="2027-01-05" unmarked={0} />);
  expect(page).toContain('In 0 of 100 invoices');
  expect(page.match(/ak-dot--right/g)).toHaveLength(100);
});

test('who sees the invoices: never "only you", and no name of an AI company', () => {
  for (const page of [<Privacy />, <Terms />, <Accuracy date={null} unmarked={null} />, <Home />]) expect(html(page)).not.toMatch(/Gemini|Groq|OpenAI|Only you/);
  expect(html(<Privacy />)).toContain('and the services that help us read and store them');
});

test('the Arabic pages have no English text, except names', () => {
  expect([...words(html(<Accuracy date={null} unmarked={null} />, 'ar'))].sort()).toEqual(['English', 'Google', 'KhalfounMehdi', 'arabic', 'invoices', 'latin', 'synthetic']);
  expect([...words(html(<Privacy />, 'ar'))].sort()).toEqual(['English', 'Google', 'cookies']);
  expect([...words(html(<Terms />, 'ar'))].sort()).toEqual(['English', 'Excel', 'Google']);
});

test('the address to write to is shown on both pages, once there is one', () => {
  for (const page of [<Privacy />, <Terms />]) {
    expect(html(page)).not.toContain('mailto:');
    contact.CONTACT = 'help@example.com';
    expect(html(page)).toContain('mailto:help@example.com');
    contact.CONTACT = '';
  }
});
