import { parseMoney } from '@akeed/shared/money';
import * as z from 'zod';
import { INVOICE_STATUSES, type InvoiceDTO, type InvoiceEditDTO, type ValuesDTO } from '../../application/dtos/invoice-dto.ts';
import { month } from './common.ts';

const amount = z.union([z.string(), z.number()]).transform((value, context) => {
  const money = parseMoney(value);
  if (money !== null) return money;
  context.addIssue({ code: 'custom', message: 'a number with 4 decimals at most' });
  return z.NEVER;
});
const text = (max: number) => z.string().trim().min(1).max(max);
const maybe = <S extends z.ZodType>(schema: S) => schema.nullable().optional();

const line = z.strictObject({
  description: z.string().trim().max(500).nullable().default(null),
  quantity: amount.nullable().default(null),
  unit_price: amount.nullable().default(null),
  discount: amount.nullable().default(null),
  line_total: amount.nullable().default(null),
});

/**
 * Send only what changed. `lines`, if sent, replaces all the lines.
 *
 * `confirm` answers a question with "yes, this is what the page says": ["line 2", "totals"].
 * `not_duplicate_of` answers the duplicate warning with "no, these are different invoices".
 */
export const editInvoiceRequest = z
  .strictObject({
    supplier: maybe(text(300)),
    invoice_number: maybe(text(100)),
    date: maybe(z.iso.date()),
    currency: maybe(z.string().regex(/^[A-Z]{3}$/)),
    lines: maybe(z.array(line).max(500)),
    subtotal: maybe(amount),
    tax: maybe(amount),
    shipping: maybe(amount),
    rounding: maybe(amount),
    total: maybe(amount),
    total_lbp: maybe(amount),
    confirm: z.array(z.string()).max(600).default([]),
    not_duplicate_of: z.array(z.int()).max(600).default([]),
  })
  .transform(({ confirm, not_duplicate_of, ...sent }): InvoiceEditDTO => {
    const changes = Object.fromEntries(Object.entries(sent).filter(([, value]) => value !== undefined));
    if ('lines' in changes) changes.lines ??= [];
    return { changes: changes as Partial<ValuesDTO>, confirm, not_duplicate_of };
  });

export const listInvoicesQuery = z.object({
  month: month.optional(),
  /** One, or several: needs_check,failed */
  status: z.string().transform((text) => text.split(',')).pipe(z.array(z.enum(INVOICE_STATUSES))).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(200).default(50),
});

export function invoiceResponse({ values, photo_key, ...invoice }: InvoiceDTO) {
  const { id, shop_id, status, failure, flags, confirmed, possible_duplicate_of } = invoice;
  const { approved_by, approved_at, created_at } = invoice;
  return {
    ...values, flags, id, shop_id, status, failure, confirmed, possible_duplicate_of,
    has_photo: photo_key !== null, approved_by, approved_at, created_at,
  };
}
