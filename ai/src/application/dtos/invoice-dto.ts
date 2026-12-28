import type { InvoiceValues, Line } from '@akeed/shared/invoice';

/** One read of an invoice. null always means "could not be read", never "not printed". */
export type InvoiceDTO = InvoiceValues<number>;
export type LineDTO = Line<number>;
