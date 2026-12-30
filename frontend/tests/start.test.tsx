import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LangProvider } from '../app/ui/core';
import { FIRST_SCRIPT, LANG_SCRIPT, ThemeChoice } from '../app/ui/site';

/** Runs a script of the page the way a browser does. */
function run(script: string, saved: Record<string, string>, pathname = '/') {
  const page = { lang: 'en', dir: 'ltr', dataset: {} as Record<string, string>, classList: { add() {} } };
  let went = '';
  const location = { pathname, search: '', replace: (to: string) => { went = to; } };
  new Function('localStorage', 'location', 'document', script)({ getItem: (key: string) => saved[key] ?? null }, location, { documentElement: page });
  return { went, lang: page.lang, dir: page.dir, theme: page.dataset.theme };
}

test('the website opens in English, or in the language that was chosen before', () => {
  expect(run(LANG_SCRIPT, {}).went).toBe('/en/');
  expect(run(LANG_SCRIPT, { 'akeed-lang': 'en' }).went).toBe('/en/');
  expect(run(LANG_SCRIPT, { 'akeed-lang': 'ar' }).went).toBe('/ar/');
});

test('an Arabic address is Arabic before React starts', () => {
  expect(run(FIRST_SCRIPT, {}, '/ar/app/invoices/5')).toMatchObject({ lang: 'ar', dir: 'rtl' });
  expect(run(FIRST_SCRIPT, {}, '/en/app/invoices/5')).toMatchObject({ lang: 'en', dir: 'ltr' });
});

test('the colours are light until somebody chooses dark', () => {
  expect(run(FIRST_SCRIPT, {}).theme).toBeUndefined();
  expect(run(FIRST_SCRIPT, { 'akeed-theme': 'system' }).theme).toBeUndefined(); // a choice of before
  expect(run(FIRST_SCRIPT, { 'akeed-theme': 'dark' }).theme).toBe('dark');
  const choice = renderToStaticMarkup(<LangProvider value="en"><ThemeChoice /></LangProvider>);
  expect(choice).toContain('Light');
  expect(choice).toContain('Dark');
  expect(choice).not.toContain('System');
});
