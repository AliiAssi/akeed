import { Buffer } from 'node:buffer';
import { DailyLimitError, VisionUnavailableError } from '../../../core/errors.ts';
import type { PhotoDTO, VisionReplyDTO } from '../../dtos/vision-dto.ts';
import type { IVisionClient } from '../../iservices/llm/ivision-client.ts';

const PER_DAY = /per.?day|daily|RPD|TPD/i;
const RETRY_IN = /(?:retry|try again) in ([\d.]+)s/i;
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const PHOTO_GOES_HERE = '%PHOTO%';

export interface ClientOptions {
  provider: string;
  url: string;
  apiKey: string;
  model: string;
  timeoutSeconds: number;
  /** More for the request, such as { reasoning_effort: 'low' }. */
  settings?: Record<string, unknown> | undefined;
  fetchImpl?: typeof fetch;
}

interface ChatCompletion {
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; total_tokens?: number };
}

/** Gemini, OpenAI, Groq and OpenRouter all accept this same request, so one client serves them all. */
export class OpenAICompatibleClient implements IVisionClient {
  readonly name: string;

  constructor(private readonly o: ClientOptions) {
    this.name = `${o.provider}:${o.model}`;
  }

  async ask(prompt: string, photo: PhotoDTO, signal?: AbortSignal): Promise<VisionReplyDTO> {
    const started = Date.now();
    const tooLong = AbortSignal.timeout(this.o.timeoutSeconds * 1000);
    let response: Response;
    let body: string;
    try {
      response = await (this.o.fetchImpl ?? fetch)(this.o.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.o.apiKey}`, 'Content-Type': 'application/json' },
        body: this.request(prompt, photo),
        signal: signal ? AbortSignal.any([signal, tooLong]) : tooLong,
      });
      body = await response.text();
    } catch (error) {
      signal?.throwIfAborted();
      throw new VisionUnavailableError(`model unreachable (${(error as Error).name})`, { retryable: true });
    }
    if (!response.ok) throw this.problem(response, body);

    let data: ChatCompletion;
    try {
      data = JSON.parse(body) as ChatCompletion;
    } catch {
      throw new VisionUnavailableError('malformed reply from the model', { retryable: true });
    }
    const choice = data?.choices?.[0];
    const text = choice?.message?.content;
    if (typeof text !== 'string' || !text.trim()) {
      throw new VisionUnavailableError('empty reply from the model', { retryable: true });
    }
    return {
      text,
      model: data.model || this.o.model,
      seconds: Math.round((Date.now() - started) / 10) / 100,
      finish: choice?.finish_reason ?? null,
      promptTokens: data.usage?.prompt_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
    };
  }

  // The photo is put in afterwards, as it is: base64 has nothing to escape in JSON.
  private request(prompt: string, photo: PhotoDTO): Uint8Array {
    const content = [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: PHOTO_GOES_HERE } },
    ];
    const [before = '', after = ''] = JSON.stringify({
      model: this.o.model,
      ...this.o.settings,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content }],
    }).split(PHOTO_GOES_HERE);
    return Buffer.concat([Buffer.from(before), photo, Buffer.from(after)]);
  }

  private problem(response: Response, body: string): VisionUnavailableError {
    const said = body.replaceAll(this.o.apiKey, '***').split(/\s+/).join(' ').trim();
    const message = `model error ${response.status}: ${said.slice(0, 700)}`;
    if (response.status === 429 && PER_DAY.test(said)) return new DailyLimitError(message);
    // Retry-After can also be a date. Then we use our own waiting time.
    const header = Number(response.headers.get('Retry-After') ?? 0) || 0;
    const hint = Number(RETRY_IN.exec(said)?.[1] ?? 0) || 0;
    return new VisionUnavailableError(message, {
      retryable: RETRYABLE.has(response.status),
      retryAfter: Math.max(hint, header),
    });
  }
}
