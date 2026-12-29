import type { Money } from '@akeed/shared/money';

export const AMOUNTS = ['subtotal', 'tax', 'shipping_and_rounding', 'total', 'total_lbp'] as const;
export type Amounts<N = Money | null> = Record<(typeof AMOUNTS)[number], N>;

export interface ExportRowDTO extends Amounts {
  /** For a link from the row to its photo. */
  id: number;
  date: string | null;
  supplier: string | null;
  invoice_number: string | null;
  currency: string | null;
  checked_by: string | null;
}

/** One month of one shop, for the Excel file that the website makes: a row per approved invoice. */
export interface ExportDTO {
  shop: string;
  month: string;
  rows: ExportRowDTO[];
  /** One for each currency. Dollars and liras are never added together. */
  totals: (Amounts<Money> & { currency: string })[];
}
