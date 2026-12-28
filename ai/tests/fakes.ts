import type { Logger } from '@akeed/shared/logging';
import type { PhotoDTO, VisionReplyDTO } from '../src/application/dtos/vision-dto.ts';
import type { IVisionClient } from '../src/application/iservices/llm/ivision-client.ts';

const INVOICE = {
  supplier: 'مؤسسة النور للتجارة' as string | null,
  invoice_number: '0417' as string | null,
  date: '2027-01-14' as string | null,
  currency: 'USD' as string | null,
  lines: [
    { description: 'مناديل ورقية', quantity: 12, unit_price: 1.5, discount: 0, line_total: 18 },
    { description: 'صابون سائل', quantity: 6, unit_price: 2.75, discount: 0, line_total: 16.5 },
  ] as Record<string, unknown>[],
  subtotal: 34.5,
  tax: 3.8,
  shipping: 0,
  rounding: 0,
  total: 38.3,
  total_lbp: 3427850,
};

export function invoice(changes: Partial<Record<keyof typeof INVOICE, unknown>> = {}) {
  return structuredClone({ ...INVOICE, ...changes }) as typeof INVOICE;
}

/** The smallest real PNG. */
export const PNG = new Uint8Array(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
);

export function memoryLogger() {
  const lines: string[] = [];
  const keep = (message: string, fields = {}) => void lines.push(`${message} ${JSON.stringify(fields)}`);
  return { info: () => {}, warn: keep, error: keep, lines } satisfies Logger & { lines: string[] };
}

/** Answers the first and the checking prompt from a script. An error is thrown. */
export class FakeVisionClient implements IVisionClient {
  readonly photos: string[] = [];

  constructor(
    private readonly first: unknown,
    private readonly check: unknown = first,
    readonly name = 'fake',
  ) {}

  async ask(prompt: string, photo: PhotoDTO): Promise<VisionReplyDTO> {
    this.photos.push(Buffer.from(photo).toString());
    const reply = prompt.startsWith('You are double-checking') ? this.check : this.first;
    if (reply instanceof Error) throw reply;
    const text = typeof reply === 'string' ? reply : JSON.stringify(reply);
    return { text, model: this.name, seconds: 1, finish: 'stop', promptTokens: 0, totalTokens: 100 };
  }
}
