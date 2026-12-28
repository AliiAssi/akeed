import { LINE_NUMBERS, TOTALS } from '@akeed/shared/rules';
import { plain, westernDigits } from '@akeed/shared/text';
import type { InvoiceDTO, LineDTO } from '../../dtos/invoice-dto.ts';

// Signs that can mean two currencies are left out on purpose (DH, £, ريال...): Akeed then asks.
const CURRENCY_SIGNS: Record<string, string> = {
  $: 'USD', US$: 'USD', دولار: 'USD', دولارأمريكي: 'USD', '€': 'EUR', يورو: 'EUR',
  LL: 'LBP', لل: 'LBP', ليرةلبنانية: 'LBP', لس: 'SYP',
  دإ: 'AED', رس: 'SAR', جم: 'EGP', LE: 'EGP', دم: 'MAD', دت: 'TND', دج: 'DZD',
  دك: 'KWD', دأ: 'JOD', رق: 'QAR', رع: 'OMR', دب: 'BHD', دع: 'IQD', '₺': 'TRY',
  لد: 'LYD',
};
const CURRENCY_CODES = new Set([
  ...Object.values(CURRENCY_SIGNS), 'GBP', 'CHF', 'CNY', 'JPY', 'CAD', 'AUD', 'SEK',
]);

/** The model's reply as an invoice, or null if it is not usable. */
export function parseReply(reply: string): InvoiceDTO | null {
  // ١٢٣ outside quotes is not valid JSON, so the digits are changed before loading
  const text = westernDigits(reply);
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    return parseInvoice(JSON.parse(json, keepLongNumbers));
  } catch {
    return null;
  }
}

// An invoice number without quotes can be longer than JavaScript's numbers: 20270114000012345
// would end in ...344 without anybody noticing. So whole numbers there are kept as they are written.
function keepLongNumbers(key: string, value: unknown, context?: { source?: string }): unknown {
  const isText = key === 'invoice_number' || key === 'supplier' || key === 'description';
  return isText && Number.isInteger(value) && context?.source ? context.source : value;
}

export function parseInvoice(raw: unknown): InvoiceDTO | null {
  if (!isObject(raw) || !Array.isArray(raw.lines)) return null;
  const numbers = <K extends string>(keys: readonly K[], from: Record<string, unknown>) =>
    Object.fromEntries(keys.map((key) => [key, toNumber(from[key])])) as Record<K, number | null>;
  return {
    supplier: toText(raw.supplier),
    invoice_number: toText(raw.invoice_number),
    date: toDate(raw.date),
    currency: toCurrency(raw.currency),
    lines: raw.lines
      .filter(isObject)
      .map((line): LineDTO => ({ description: toText(line.description), ...numbers(LINE_NUMBERS, line) })),
    ...numbers(TOTALS, raw),
    total_lbp: toNumber(raw.total_lbp),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  let text = westernDigits(typeof value === 'string' ? value : JSON.stringify(value));
  text = text
    .replaceAll('٫', '.')
    .replace(/(?:[\p{L}\p{Nl}\p{No}]\.?)+/gu, '') // ل.ل. or د.إ, together with their dots
    .replace(/[^\p{Nd}.,-]/gu, '');
  // 1.234,50 or 20 288,90: here the comma is the decimal point
  const comma = /^(.*),(\d{1,2})$/.exec(text);
  if (comma) text = `${comma[1]?.replaceAll('.', '')}.${comma[2]}`;
  text = text.replaceAll(',', '');
  const number = text === '' ? Number.NaN : Number(text);
  return Number.isFinite(number) ? number : null;
}

export function toText(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return westernDigits(String(value)).split(/\s+/).join(' ').trim() || null;
}

export function toDate(value: unknown): string | null {
  const found = /^(\d{4})(-?)(\d{2})\2(\d{2})$/.exec(westernDigits(String(value || '')).trim());
  if (!found || found[1] === '0000') return null;
  const day = `${found[1]}-${found[3]}-${found[4]}`;
  const parsed = new Date(`${day}T00:00:00Z`);
  // JavaScript turns February 30 into March 2
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : null;
}

export function toCurrency(value: unknown): string | null {
  // without spaces, dots, and the invisible marks that set the writing direction
  const text = String(value || '')
    .replace(/[\s.\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .toUpperCase();
  const code = Object.hasOwn(CURRENCY_SIGNS, text) ? (CURRENCY_SIGNS[text] as string) : text;
  return CURRENCY_CODES.has(code) ? code : null;
}

/** Only the digits: INV-٣٨٥٦٤ and 38564-INV are the same invoice number. */
export function plainNumber(text: string | null): string {
  return westernDigits(text ?? '').replace(/\P{Nd}/gu, '') || plain(text);
}
