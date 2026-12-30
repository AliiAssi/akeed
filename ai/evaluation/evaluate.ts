/**
 * Akeed: test how well a model reads the invoices, and how often it is wrong without saying so.
 *
 * Run from the ai/ folder:
 *   npm run evaluate run gemini -- --data akeed_practice   # practice first
 *   npm run evaluate run gemini                            # the real 100
 *   npm run evaluate report                                # the table
 *
 * It uses the app's own prompts, model client, reader and yellow-mark rule, so it tests what we
 * ship. Every reply is saved, so stopping and starting again never repeats a call. Results are kept
 * in a folder named after the prompts: change a prompt and you start from zero.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { LINE_NUMBERS, SINGLE_PARTS, TOTALS } from '@akeed/shared/rules';
import { plain } from '@akeed/shared/text';
import type { InvoiceDTO } from '../src/application/dtos/invoice-dto.ts';
import type { PhotoDTO } from '../src/application/dtos/vision-dto.ts';
import type { IVisionClient } from '../src/application/iservices/llm/ivision-client.ts';
import { buildVisionClient } from '../src/application/services/llm/providers.ts';
import { ResilientVisionClient, sleep } from '../src/application/services/llm/resilient-client.ts';
import { toPhoto } from '../src/application/services/reading-service.ts';
import { findFlags, same } from '../src/application/services/reading/flag-rule.ts';
import { parseInvoice, parseReply } from '../src/application/services/reading/parser.ts';
import { loadConfig } from '../src/core/config.ts';
import { DailyLimitError, VisionUnavailableError } from '../src/core/errors.ts';
import { CHECK_READ, FIRST_READ } from '../src/core/prompts.ts';

export const HERE = fileURLToPath(new URL('.', import.meta.url));

/** Name: provider, model, calls per minute, more for the request. The free limits are lower (3.8 Flash: 8): check yours. */
const MODELS: Record<string, [provider: string, model: string, perMinute: number, settings?: Record<string, unknown>]> = {
  gemini: ['gemini', 'gemini-3.8-flash', 60],
  'gemini-lite': ['gemini', 'gemini-3.5-flash-lite', 10],
  groq: ['groq', 'qwen/qwen3.8-27b', 2],
  gemma: ['openrouter', 'google/gemma-4-31b-it:free', 10],
  // This one costs money: https://developers.openai.com/api/docs/pricing
  sol: ['openai', 'gpt-5.6-sol', 60, { reasoning_effort: 'low' }],
};
const PROMPTS = { a: FIRST_READ, b: CHECK_READ };
type Read = keyof typeof PROMPTS;
const READS: Read[] = ['a', 'b'];
export const PROMPTS_ID = createHash('sha256').update(Object.values(PROMPTS).join('\0')).digest('hex').slice(0, 8);

export interface Answer {
  id: string;
  image: string;
  digits: string;
  currency?: string | null;
  [key: string]: unknown;
}

export interface Options {
  data: string;
  results: string;
  limit?: number | undefined;
  promptsId?: string;
}

interface Saved {
  text: string;
  seconds: number;
  finish: string | null;
  prompt_tokens: number;
  total_tokens: number;
  model: string;
  when: string;
}

const today = () => new Date().toISOString().slice(0, 10);

// ---------- calling the model ----------

/** Keeps calls under the limit per minute. */
class PacedClient implements IVisionClient {
  readonly name: string;
  private next = 0;

  constructor(
    private readonly inner: IVisionClient,
    private readonly perMinute: number,
  ) {
    this.name = inner.name;
  }

  async ask(prompt: string, photo: PhotoDTO) {
    const at = Math.max(Date.now(), this.next);
    this.next = at + 60_000 / this.perMinute;
    await sleep((at - Date.now()) / 1000);
    return this.inner.ask(prompt, photo);
  }
}

export function loadAnswers(data: string): Answer[] {
  const text = readFileSync(join(data, 'answers.jsonl'), 'utf8');
  return text.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as Answer);
}

export async function run(name: string, options: Options, client?: IVisionClient): Promise<void> {
  const [provider, model, perMinute, settings] = MODELS[name] ?? [];
  if (!provider || !model || !perMinute) throw new Error(`Unknown model ${name}. Known: ${Object.keys(MODELS).join(', ')}`);
  const data = findData(options.data);
  const folder = join(options.results, PROMPTS_ID, basename(data), name);
  mkdirSync(folder, { recursive: true });
  const jobs = loadAnswers(data)
    .slice(0, options.limit)
    .flatMap((answer) => READS.map((read) => ({ answer, read, path: join(folder, `${answer.id}_${read}.json`) })))
    .filter((job) => !existsSync(job.path));
  console.log(`${name}: ${jobs.length} calls to make (prompts ${PROMPTS_ID})`);

  const reader =
    client ??
    new ResilientVisionClient(
      new PacedClient(buildVisionClient(loadConfig(process.env), provider, model, undefined, settings), perMinute),
      { attempts: 6, firstWait: 5, maxWait: 300 },
    );
  let stop = '';
  let done = 0;

  const worker = async () => {
    for (let job = jobs.shift(); job && !stop; job = jobs.shift()) {
      const photo = toPhoto(readFileSync(join(data, job.answer.image)));
      try {
        const reply = await reader.ask(PROMPTS[job.read], photo);
        const saved: Saved = {
          text: reply.text,
          seconds: reply.seconds,
          finish: reply.finish,
          prompt_tokens: reply.promptTokens,
          total_tokens: reply.totalTokens,
          model: reply.model,
          when: today(),
        };
        writeFileSync(job.path, JSON.stringify(saved));
        if (++done % 20 === 0) console.log(`  ${done} done`);
      } catch (error) {
        if (!(error instanceof VisionUnavailableError)) throw error;
        if (error instanceof DailyLimitError) {
          stop ||= `Daily limit reached. Run the same command again tomorrow.\n  ${error.message}`;
        } else if (!error.retryable) stop ||= `Stopped: ${error.message}`;
        else console.log(`  one call failed, run again to retry it: ${error.message}`);
      }
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  console.log(`${done} new replies saved in ${folder}`);
  if (stop) throw new Error(stop);
}

// ---------- scoring ----------

type Mistakes = Record<string, string[]>;

/** { part: what is wrong } for every checked value in the first read. */
function mistakes(a: InvoiceDTO, truth: InvoiceDTO): Mistakes {
  type Value = number | string | null;
  const wrong = <K extends string>(keys: readonly K[], got: Record<K, Value>, right: Record<K, Value>, label = '') =>
    keys
      .filter((key) => !same(key, got[key], right[key]))
      .map((key) => `${label}${key}: read ${JSON.stringify(got[key])}, should be ${JSON.stringify(right[key])}`);

  const bad: Mistakes = {};
  for (const part of SINGLE_PARTS) bad[part] = wrong([part], a, truth);
  bad.totals = wrong(TOTALS, a, truth);
  if (a.lines.length !== truth.lines.length) {
    bad['line list'] = [`read ${a.lines.length} lines, should be ${truth.lines.length}`];
  } else {
    truth.lines.forEach((right, i) => {
      const line = a.lines[i];
      if (line) bad[`line ${i + 1}`] = wrong(LINE_NUMBERS, line, right, `line ${i + 1} `);
    });
  }
  return Object.fromEntries(Object.entries(bad).filter(([, what]) => what.length > 0));
}

/**
 * What the person is really asked. One wrong line total also breaks the sum of the lines, so
 * 'line 2' + 'line list' is one question. Not merged if rows are missing. Only for counting.
 */
function questions(a: InvoiceDTO, b: InvoiceDTO, asks: string[], bad: Mistakes): string[] {
  const others = asks.some((part) => part === 'totals' || /^line \d+$/.test(part));
  const sameRows = a.lines.length === b.lines.length && !('line list' in bad);
  return others && sameRows ? asks.filter((part) => part !== 'line list') : asks;
}

export interface Row {
  id: string;
  digits: string;
  bad: Mistakes;
  asks: string[];
  asked: string[];
  silent: string[];
  names: boolean;
  seconds: number;
  tokens: number;
  model: string;
  when: string;
}

export function score(folder: string, answers: Answer[]): Row[] {
  const rows: Row[] = [];
  for (const key of answers) {
    const files = READS.map((read) => join(folder, `${key.id}_${read}.json`));
    if (!files.every((file) => existsSync(file))) continue;
    const [first, check] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')) as Saved) as [Saved, Saved];
    const [a, b] = [parseReply(first.text), parseReply(check.text)];
    const truth = parseInvoice({ total_lbp: 0, ...key }); // no test invoice shows a lira total
    if (!truth || (key.currency && truth.currency === null)) {
      throw new Error(`parser.ts does not know the currency ${key.currency}`);
    }
    let [bad, asks, asked]: [Mistakes, string[], string[]] = [
      { everything: ['reply was not usable'] }, ['everything'], ['all'], // "I couldn't read this one"
    ];
    if (a && b) {
      bad = mistakes(a, truth);
      asks = Object.keys(findFlags(a, b));
      asked = questions(a, b, asks, bad);
    }
    const names = (invoice: InvoiceDTO) => invoice.lines.map((line) => plain(line.description)).join('\n');
    rows.push({
      id: key.id,
      digits: key.digits,
      bad,
      asks,
      asked,
      silent: Object.keys(bad).filter((part) => !asks.includes(part)),
      names: a !== null && names(a) === names(truth),
      seconds: first.seconds + check.seconds,
      tokens: first.total_tokens + check.total_tokens,
      model: first.model,
      when: first.when > check.when ? first.when : check.when,
    });
  }
  return rows;
}

const count = (rows: Row[], test: (row: Row) => boolean) => `${rows.filter(test).length} of ${rows.length}`;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? (sorted[middle] as number) : mean(sorted.slice(middle - 1, middle + 1));
};
/** The supplier is a name, so it has its own rows. */
const numbers = (parts: string[]) => parts.filter((part) => part !== 'supplier');
const right = (...parts: string[]) => (row: Row) => !['everything', ...parts].some((part) => part in row.bad);
const totalOk = (row: Row) => right()(row) && !row.bad.totals?.some((what) => what.startsWith('total:'));
const linesOk = (row: Row) => !Object.keys(row.bad).some((part) => part === 'everything' || part.startsWith('line'));
const numbersOk = (row: Row) => numbers(Object.keys(row.bad)).length === 0;

const table = (all: number): [label: string, value: (rows: Row[]) => string][] => [
  ['Invoices scored', (R) => `${R.length} of ${all}`],
  ['Total amount is right', (R) => count(R, totalOk)],
  ['Date and invoice number are right', (R) => count(R, right('date', 'invoice_number'))],
  ['Currency is right', (R) => count(R, right('currency'))],
  ['Every line item is right', (R) => count(R, linesOk)],
  ['Every checked number is right', (R) => count(R, numbersOk)],
  ['... on ١٢٣ invoices only', (R) => count(R.filter((row) => row.digits === 'ARABIC_INDIC'), numbersOk)],
  ['Supplier name is exact', (R) => count(R, right('supplier'))],
  ['Every item name is exact', (R) => count(R, (row) => row.names)],
  ['**Wrong number that was not flagged**', (R) => count(R, (row) => numbers(row.silent).length > 0)],
  ['Wrong supplier name that was not flagged', (R) => count(R, (row) => row.silent.includes('supplier'))],
  ['Questions asked per invoice', (R) => mean(R.map((row) => row.asked.length)).toFixed(2)],
  ['Invoices with no question', (R) => count(R, (row) => row.asks.length === 0)],
  [
    'Needless questions (nothing was wrong)',
    (R) => String(R.flatMap((row) => row.asked.filter((part) => part !== 'all' && !(part in row.bad))).length),
  ],
  ['Seconds per invoice (both reads)', (R) => median(R.map((row) => row.seconds)).toFixed(0)],
  ['Tokens per invoice (both reads)', (R) => mean(R.map((row) => row.tokens)).toFixed(0)],
  ['Handwritten invoices', () => 'not tested yet'],
  ['Lira totals', () => 'not tested yet'],
  ['Model and date', (R) => `${R[0]?.model}, ${R.map((row) => row.when).sort().at(-1)}`],
];

export function report(options: Options): string {
  const promptsId = options.promptsId ?? PROMPTS_ID;
  const data = findData(options.data);
  const answers = loadAnswers(data);
  const base = join(options.results, promptsId, basename(data));
  const folders = existsSync(base)
    ? readdirSync(base, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
    : [];
  const scored = folders.map((name) => ({ name, rows: score(join(base, name), answers) }));
  const results = scored.filter(({ rows }) => rows.length > 0);
  if (results.length === 0) throw new Error(`No results yet for prompts ${promptsId}. Use the run command first.`);

  let text = `Prompts ${promptsId}, ${basename(data)}\n\n`;
  for (const { name, rows } of scored.filter(({ rows }) => rows.length < answers.length)) {
    const missing = answers.length - rows.length;
    text += `**NOT FINISHED: ${name} is missing ${missing} of ${answers.length} invoices. Run it again before comparing.**\n\n`;
  }
  text += `| What is checked | ${results.map(({ name }) => name).join(' | ')} |\n`;
  text += `${'|---'.repeat(results.length + 1)}|\n`;
  for (const [label, value] of table(answers.length)) {
    text += `| ${label} | ${results.map(({ rows }) => value(rows)).join(' | ')} |\n`;
  }
  for (const { name, rows } of results) {
    text += `\n## Mistakes: ${name}\n`;
    for (const row of rows) {
      for (const [part, what] of Object.entries(row.bad)) {
        text += `- ${row.silent.includes(part) ? 'NOT FLAGGED' : 'flagged'} | ${row.id} | ${what.join('; ')}\n`;
      }
    }
  }
  writeFileSync(join(base, 'report.md'), text);
  console.log(`${text}\nSaved in ${join(base, 'report.md')}`);
  return text;
}

function findData(name: string): string {
  return existsSync(join(HERE, name)) ? join(HERE, name) : name;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      data: { type: 'string', default: 'akeed_testset' },
      results: { type: 'string', default: join(HERE, 'results') },
      limit: { type: 'string' },
    },
  });
  const options = { ...values, limit: values.limit ? Number(values.limit) : undefined };
  const [command, model = ''] = positionals;
  if (command === 'run') await run(model, options);
  else if (command === 'report') report(options);
  else throw new Error('Use: run <model>, or report');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
