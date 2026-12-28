import type { FlagReason, InvoiceValues, Line, OtherValues } from '@akeed/shared/invoice';
import type { Money } from '@akeed/shared/money';
import type { Reading } from '@akeed/shared/reading';

/**
 * reading:     the AI is working on it
 * failed:      the AI could not read it: read again, or type the values
 * needs_check: something is yellow
 * ready:       nothing is yellow, waiting for a person to approve
 */
export const INVOICE_STATUSES = ['reading', 'failed', 'needs_check', 'ready', 'approved'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export type ValuesDTO = InvoiceValues<Money>;
export type LineDTO = Line<Money>;

/** One yellow part: "date", "totals", "line 2", "line list"... */
export interface FlagDTO {
  part: string;
  reasons: FlagReason[];
  /** What the second read saw, to offer as a choice. */
  other_values: OtherValues;
}

/** The AI service's answer. */
export interface ReadingDTO {
  values: ValuesDTO;
  flags: FlagDTO[];
  model: string;
  raw: Reading;
}

/** The part of an invoice that changes when a person works on it. */
export interface InvoiceStateDTO {
  values: ValuesDTO;
  flags: FlagDTO[];
  /** Parts where a person said "yes, this is what the page says". */
  confirmed: string[];
}

export interface InvoiceDTO extends InvoiceStateDTO {
  id: number;
  shop_id: number;
  status: InvoiceStatus;
  failure: string | null;
  photo_key: string | null;
  photo_type: string | null;
  /** Other invoices of this shop that look like the same one, until a person says they are not. */
  possible_duplicate_of: number[];
  not_duplicate_of: number[];
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  version: number;
}

/** What to write in the database. What is left out stays as it is. */
export interface InvoiceChangeDTO extends Partial<InvoiceStateDTO> {
  status?: InvoiceStatus;
  failure?: string | null;
  reading_until?: string | null;
  photo_key?: null;
  photo_type?: null;
  not_duplicate_of?: number[];
  ai_model?: string;
  ai_reading?: Reading;
  approver_id?: number | null;
  approved_at?: string | null;
}

export interface InvoicePageDTO {
  items: InvoiceDTO[];
  total: number;
}

export interface InvoiceSearchDTO {
  /** 2027-01 */
  month?: string | undefined;
  status?: InvoiceStatus | undefined;
  page: number;
  page_size: number;
}

export interface InvoiceEditDTO {
  changes: Partial<ValuesDTO>;
  confirm: string[];
  not_duplicate_of: number[];
}
