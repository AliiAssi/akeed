import { Blob as NodeBlob } from 'node:buffer';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { kindOf } from '../app/photos';
import TryIt from '../app/try/try';
import { LangProvider, type Lang } from '../app/ui/core';

const page = (lang: Lang) => renderToStaticMarkup(<LangProvider value={lang}><TryIt /></LangProvider>);

test('the page shows the three samples in both languages before any script runs', () => {
  expect(page('en')).toContain('Pick an invoice</h1>');
  expect(page('ar')).toContain('اختر فاتورة</h1>');
  for (const lang of ['en', 'ar'] as const) expect(page(lang).match(/class="t-sheet/g)).toHaveLength(3);
});

test('a file is known by what is in it, not by its name', async () => {
  const kind = async (...parts: (string | number[])[]) => kindOf(new Uint8Array(await new NodeBlob(parts.map((p) => (typeof p === 'string' ? p : new Uint8Array(p)))).arrayBuffer()));
  expect(await kind([0xff, 0xd8, 0xff, 0xe1])).toBe('photo');
  expect(await kind([0x89], 'PNG\r\n')).toBe('photo');
  expect(await kind([0, 0, 0, 24], 'ftypheic')).toBe('heic');
  expect(await kind([0, 0, 0, 24], 'ftypavif')).toBe('photo');
  expect(await kind('\n%PDF-1.7')).toBe('pdf');
  expect(await kind('hello')).toBe('other');
  expect(await kind()).toBe('other');
});
