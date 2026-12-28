import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { type Answer, HERE, PROMPTS_ID, loadAnswers, report, run, score } from '../evaluation/evaluate.ts';
import { parseInvoice } from '../src/application/services/reading/parser.ts';
import { DailyLimitError } from '../src/core/errors.ts';
import { FakeVisionClient, PNG, invoice } from './fakes.ts';

vi.spyOn(console, 'log').mockImplementation(() => {});

// Invented, because the real answers are not in git
const { total_lbp: _, ...PRINTED } = invoice();
const ANSWERS: Answer[] = Array.from({ length: 8 }, (_, i) => ({
  ...PRINTED,
  id: `T${i}`,
  invoice_number: `INV-${i}`,
  digits: i % 4 === 0 ? 'ARABIC_INDIC' : 'WESTERN',
  image: `images/T${i}.png`,
}));
const [FIRST, SECOND] = ANSWERS as [Answer, Answer];

let results: string;
beforeEach(() => {
  results = mkdtempSync(join(tmpdir(), 'akeed-'));
  mkdirSync(join(results, 'practice', 'images'), { recursive: true });
  for (const key of ANSWERS) writeFileSync(join(results, 'practice', key.image), PNG);
  writeFileSync(join(results, 'practice', 'answers.jsonl'), ANSWERS.map((key) => JSON.stringify(key)).join('\n'));
});
const options = (more = {}) => ({ data: join(results, 'practice'), results, ...more });

function save(folder: string, key: Answer, first: unknown, check: unknown): void {
  mkdirSync(folder, { recursive: true });
  for (const [read, reply] of [['a', first], ['b', check]] as const) {
    const text = typeof reply === 'string' ? reply : JSON.stringify({ total_lbp: 0, ...(reply as object) });
    const saved = { text, seconds: 1, total_tokens: 10, model: 'm', when: '2026' };
    writeFileSync(join(folder, `${key.id}_${read}.json`), JSON.stringify(saved));
  }
}

test('a perfect read of every invoice', () => {
  for (const key of ANSWERS) save(results, key, key, key);
  const rows = score(results, ANSWERS);
  expect(rows.length).toBe(8);
  expect(rows.every((row) => Object.keys(row.bad).length === 0 && row.asks.length === 0 && row.names)).toBe(true);
});

test('a mistake both reads make is counted as silent', () => {
  const wrong = { ...FIRST, invoice_number: 'INV-9' };
  save(results, FIRST, wrong, wrong);
  expect(score(results, ANSWERS)[0]?.silent).toEqual(['invoice_number']);
});

test('one wrong line total is one question', () => {
  const wrong = structuredClone(SECOND) as Answer & { lines: { line_total: number }[] };
  (wrong.lines[1] as { line_total: number }).line_total += 100;
  save(results, SECOND, wrong, SECOND);
  expect(score(results, ANSWERS)[0]).toMatchObject({ asks: ['line list', 'line 2'], asked: ['line 2'], silent: [] });
});

test('a row missing from both reads is still asked about', () => {
  const short = structuredClone(SECOND) as Answer & { lines: unknown[] };
  short.lines.pop();
  save(results, SECOND, short, short);
  expect(score(results, ANSWERS)[0]?.asked).toEqual(['line list']);
});

test('an unusable reply is a mistake but not a silent one', () => {
  save(results, FIRST, 'sorry', 'sorry');
  const [row] = score(results, ANSWERS);
  expect([Object.keys(row?.bad ?? {}), row?.silent]).toEqual([['everything'], []]);
});

test('run saves the replies, and the report warns about missing ones', async () => {
  await run('gemini', options({ limit: 3 }), new FakeVisionClient(FIRST));
  const text = report(options());
  expect(text).toContain('missing 5 of 8');
  expect(text).toContain('| Invoices scored | 3 of 8 |');
  const again = new FakeVisionClient(FIRST);
  await run('gemini', options({ limit: 3 }), again);
  expect(again.photos).toEqual([]); // nothing is asked twice
});

test('the daily limit stops the run', async () => {
  const limited = new FakeVisionClient(new DailyLimitError('20 a day'));
  await expect(run('gemini', options(), limited)).rejects.toThrow('Daily limit');
  expect(limited.photos.length).toBeLessThanOrEqual(4);
});

test('other prompts never reuse old results', () => {
  save(join(results, PROMPTS_ID, 'practice', 'gemini'), FIRST, FIRST, SECOND);
  expect(report(options())).toContain('1 of 8');
  expect(() => report(options({ promptsId: 'changed' }))).toThrow('No results yet');
});

const practice = join(HERE, 'akeed_practice');
test.skipIf(!existsSync(practice))('every practice answer can be read', () => {
  cpSync(join(practice, 'answers.jsonl'), join(results, 'answers.jsonl'));
  expect(loadAnswers(results).every((key) => parseInvoice(key)?.currency)).toBe(true);
});
