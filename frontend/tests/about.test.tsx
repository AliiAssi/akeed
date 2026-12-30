import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';
import Privacy from '../app/about/privacy';
import Terms from '../app/about/terms';
import Home from '../app/home/home';
import { LangProvider, type Lang } from '../app/ui/core';

const contact = vi.hoisted(() => ({ CONTACT: '' }));
vi.mock('../app/contact', () => contact);
beforeEach(() => { contact.CONTACT = ''; });

const html = (page: ReactNode, lang: Lang = 'en') => renderToStaticMarkup(<LangProvider value={lang}>{page}</LangProvider>);
const words = (page: string) => new Set(page.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replace(/&\w+;/g, ' ').match(/[A-Za-z]{3,}/g));

test('who sees the invoices: never "only you", and no name of an AI company', () => {
  for (const page of [<Privacy />, <Terms />, <Home />]) expect(html(page)).not.toMatch(/Gemini|Groq|OpenAI|Only you/);
  expect(html(<Privacy />)).toContain('and the services that help us read and store them');
});

test('the Arabic pages have no English text, except names', () => {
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
