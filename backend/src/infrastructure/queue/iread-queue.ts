export interface ReadMessage {
  invoice_id: number;
}

/** Invoices waiting for the AI. Cloudflare gives them to us a few at a time: see wrangler.toml. */
export interface IReadQueue {
  add(invoiceId: number): Promise<void>;
}
