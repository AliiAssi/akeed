// What an invoice is, for both services. The names are those of the API, the database and the
// prompts, so nothing is renamed on the way.

/** N: `number` as the AI reads it, or the exact text the backend keeps ("38.3"). */
export interface Line<N> {
  description: string | null;
  quantity: N | null;
  unit_price: N | null;
  discount: N | null;
  line_total: N | null;
}

/** What is written on the invoice. null means "could not be read", never "not printed". */
export interface InvoiceValues<N> {
  supplier: string | null;
  invoice_number: string | null;
  /** 2027-01-14 */
  date: string | null;
  currency: string | null;
  lines: Line<N>[];
  subtotal: N | null;
  tax: N | null;
  shipping: N | null;
  rounding: N | null;
  total: N | null;
  total_lbp: N | null;
}

/**
 * reads_differ: the two reads gave different values
 * maths:        the numbers do not add up
 * unreadable:   the model could not read the value
 */
export type FlagReason = 'maths' | 'reads_differ' | 'unreadable';

/** What the second read saw, to offer as a choice: { quantity: 9 } */
export type OtherValues = Record<string, number | string>;
