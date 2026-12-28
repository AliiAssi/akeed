import type { Reading, ReadingAnswer } from '@akeed/shared/reading';
import { expect, test, vi } from 'vitest';
import type { PhotoDTO } from '../src/application/dtos/vision-dto.ts';
import type { IVisionClient } from '../src/application/iservices/llm/ivision-client.ts';
import { ReadingService } from '../src/application/services/reading-service.ts';
import { answer } from '../src/core/answer.ts';
import { loadConfig } from '../src/core/config.ts';
import { DailyLimitError, VisionUnavailableError } from '../src/core/errors.ts';
import type { ClientOptions } from '../src/application/services/llm/openai-compatible-client.ts';
import { buildModels } from '../src/core/registry.ts';
import { FakeVisionClient, PNG, invoice, memoryLogger } from './fakes.ts';

vi.spyOn(console, 'log').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});

/** The whole service, with these models instead of the real ones. */
function read(models: IVisionClient[], options: { photo?: Uint8Array; seconds?: number; each?: string } = {}) {
  const env = { GEMINI_API_KEY: 'not-a-real-key', VISION_SECONDS_PER_MODEL: options.each ?? '5' };
  return answer(env, options.photo ?? PNG, options.seconds, (c) => c.singleton('models', () => models));
}
const reading = (got: ReadingAnswer): Reading => {
  if (!got.ok) throw new Error(`${got.code}: ${got.message}`);
  return got.reading;
};

class Silent extends FakeVisionClient {
  readonly stopped: string[] = [];

  override ask(prompt: string, _: PhotoDTO, signal?: AbortSignal): Promise<never> {
    return new Promise((_, reject) => {
      signal?.addEventListener('abort', () => {
        this.stopped.push(prompt);
        reject(signal.reason);
      });
    });
  }
}

test('reads an invoice and marks the doubt', async () => {
  const other = invoice();
  Object.assign(other.lines[1] as object, { quantity: 9 });
  const vision = new FakeVisionClient(invoice(), other);
  const got = reading(await read([vision]));
  expect(got.invoice).toMatchObject({ supplier: 'مؤسسة النور للتجارة', total_lbp: 3427850 });
  expect(got.flags).toEqual({ 'line 2': ['reads_differ'] });
  expect(got.other_values).toEqual({ 'line 2': { quantity: 9 } });
  expect(got.tokens).toBe(200);
  expect(vision.photos.length).toBe(2);
  expect(vision.photos[0]).toMatch(/^data:image\/png;base64,iVBOR/);
});

test.each([
  ['sorry', 'unusable_reply'],
  [new DailyLimitError('20 a day'), 'daily_limit'],
])('the problem %s has a clear code', async (first, code) => {
  expect(await read([new FakeVisionClient(first)])).toMatchObject({ ok: false, code });
});

test.each([[new DailyLimitError('20 a day')], [new VisionUnavailableError('bad key')], ['sorry']])(
  'another model reads what the first cannot: %s',
  async (problem) => {
    const second = new FakeVisionClient(invoice(), undefined, 'second');
    // One good answer of the first model is not mixed with one of the second
    const got = await read([new FakeVisionClient(invoice({ total: 1 }), problem, 'first'), second]);
    expect(reading(got)).toMatchObject({ model: 'second', flags: {}, invoice: { total: 38.3 } });
    expect(second.photos.length).toBe(2);
    expect(got.warnings).toMatchObject([{ message: 'first could not read an invoice' }]);
  },
);

test('the second model rests while the first works', async () => {
  const second = new FakeVisionClient(invoice(), undefined, 'second');
  const got = await read([new FakeVisionClient(invoice(), undefined, 'first'), second]);
  expect([reading(got).model, second.photos, got.warnings]).toEqual(['first', [], []]);
});

test('when no model can, the problem that may pass is told', async () => {
  const [today, busy] = [new DailyLimitError('20 a day'), new VisionUnavailableError('busy')];
  for (const [first, second, code] of [
    [today, today, 'daily_limit'],
    [today, busy, 'vision_unavailable'], // tomorrow is too late: it may work in a minute
    [busy, today, 'vision_unavailable'],
    ['sorry', busy, 'unusable_reply'],
  ]) {
    expect(await read([new FakeVisionClient(first), new FakeVisionClient(second)])).toMatchObject({ code });
  }
});

test('a model that never answers is left behind, and asked to stop', async () => {
  const stuck = new Silent(null, null, 'stuck');
  const got = await read([stuck, new FakeVisionClient(invoice(), undefined, 'second')], { each: '0.05' });
  expect(reading(got).model).toBe('second');
  expect(stuck.stopped.length).toBe(2);
  expect(got.warnings).toEqual([{ message: 'stuck could not read an invoice', problem: 'no answer in 0s' }]);
});

test('when one of the two reads fails, the other is stopped', async () => {
  class HalfSilent extends Silent {
    override ask(prompt: string, photo: PhotoDTO, signal?: AbortSignal): Promise<never> {
      if (prompt.startsWith('You are double-checking')) return super.ask(prompt, photo, signal);
      return Promise.reject(new VisionUnavailableError('down'));
    }
  }
  const half = new HalfSilent(null);
  expect(await read([half])).toMatchObject({ code: 'vision_unavailable' });
  expect(half.stopped.length).toBe(1);
});

test('all models get their turn in the time the caller waits', async () => {
  const started = Date.now();
  const models = [new Silent(null), new Silent(null), new FakeVisionClient(invoice(), undefined, 'third')];
  expect(reading(await read(models, { each: '50', seconds: 0.3 })).model).toBe('third');
  expect(Date.now() - started).toBeLessThan(1000);
});

test('the first model gets half of the time and leaves what it does not use', async () => {
  const times: number[] = [];
  class Timed extends ReadingService {
    protected override async readWith(_: IVisionClient, __: PhotoDTO, seconds: number): Promise<never> {
      times.push(Math.round(seconds));
      throw new VisionUnavailableError('down');
    }
  }
  const three = [1, 2, 3].map(() => new FakeVisionClient(null));
  for (const seconds of [91, 300, undefined]) {
    await expect(new Timed(three, 140, memoryLogger()).read(PNG, seconds)).rejects.toThrow('down');
  }
  // Here every model fails at once, so the last one still has nearly everything
  expect(times).toEqual([43, 43, 86, 140, 140, 140, 140, 140, 140]);
});

const names = (changes = {}, logger = memoryLogger()) =>
  buildModels(loadConfig({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q', ...changes }), logger).map(({ name }) => name);

test('the models and their order', () => {
  const [logger, gemini] = [memoryLogger(), ['gemini:gemini-3.8-flash', 'gemini:gemini-3.5-flash-lite']];
  expect(names({}, logger)).toEqual([...gemini, 'groq:qwen/qwen3.8-27b']);
  expect(logger.lines).toEqual([]);

  // Without its key a fallback is skipped, and we are told
  expect(names({ GROQ_API_KEY: '' }, logger)).toEqual(gemini);
  expect(logger.lines.join()).toContain('GROQ_API_KEY must be set');

  const free = { VISION_MODELS: 'openrouter:a/b:free', OPENROUTER_API_KEY: 'o' };
  expect(names(free)).toEqual(['openrouter:a/b:free']);
});

test('only the first model may think for long', () => {
  const models = buildModels(loadConfig({ GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' }), memoryLogger());
  const seconds = models.map((model) => (model as unknown as { inner: { o: ClientOptions } }).inner.o.timeoutSeconds);
  expect(seconds).toEqual([120, 30, 30]);
});

test.each(['', 'gemini', 'gemini:', 'nobody:x', 'openai:gpt'])('the first model must work, not "%s"', (models) => {
  expect(() => names({ VISION_MODELS: models })).toThrow();
});

test('wrong settings are named', () => {
  expect(() => loadConfig({ VISION_TIMEOUT_SECONDS: 'soon' })).toThrow('VISION_TIMEOUT_SECONDS');
});

test('a bad file never reaches the model', async () => {
  const vision = new FakeVisionClient(invoice());
  for (const file of ['', 'hello', '%PDF-1.7']) {
    expect(await read([vision], { photo: Buffer.from(file) })).toMatchObject({ code: 'bad_file' });
  }
  expect(vision.photos).toEqual([]);
});
