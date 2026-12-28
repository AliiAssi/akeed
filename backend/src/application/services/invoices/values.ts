import type { FlagReason, InvoiceValues } from '@akeed/shared/invoice';
import { moneyFromNumber } from '@akeed/shared/money';
import type { Reading } from '@akeed/shared/reading';
import { LINE_NUMBERS, TOTALS } from '@akeed/shared/rules';
import { plain, westernDigits } from '@akeed/shared/text';
import { ReadingFailedError } from '../../../core/exceptions.ts';
import type { FlagDTO, LineDTO, ReadingDTO, ValuesDTO } from '../../dtos/invoice-dto.ts';

export function emptyValues(): ValuesDTO {
  return {
    supplier: null, invoice_number: null, date: null, currency: null, lines: [],
    subtotal: null, tax: null, shipping: null, rounding: null, total: null, total_lbp: null,
  };
}

/** INV-٠٤١٧ and 417 are the same invoice number. null, which equals nothing, if it has no digits. */
export function numberKey(invoiceNumber: string | null): string | null {
  return westernDigits(invoiceNumber ?? '').replace(/[^0-9]/g, '').replace(/^0+/, '') || null;
}

/** شركة الأمل and شركه الامل are the same name. */
export function nameKey(supplier: string | null): string | null {
  return plain(supplier) || null;
}

/** The AI service's answer, with its numbers as exact amounts. */
export function parseReading(reading: Reading): ReadingDTO {
  const { invoice } = reading;
  const amounts = <K extends string>(keys: readonly K[], from: Record<K, number | null>) =>
    Object.fromEntries(keys.map((key) => [key, amount(from[key])])) as Record<K, string | null>;
  return {
    values: {
      ...headOf(invoice),
      lines: invoice.lines.map((line): LineDTO => ({ description: line.description, ...amounts(LINE_NUMBERS, line) })),
      ...amounts(TOTALS, invoice),
      total_lbp: amount(invoice.total_lbp),
    },
    flags: Object.entries(reading.flags).map(
      ([part, reasons]: [string, FlagReason[]]): FlagDTO => ({ part, reasons, other_values: reading.other_values[part] ?? {} }),
    ),
    model: reading.model,
    raw: reading,
  };
}

function headOf({ supplier, invoice_number, date, currency }: InvoiceValues<unknown>) {
  return { supplier, invoice_number, date, currency };
}

function amount(value: number | null): string | null {
  if (value === null) return null;
  const money = moneyFromNumber(value);
  if (money === null) throw new ReadingFailedError('unusable_reply'); // never drop a number silently
  return money;
}
