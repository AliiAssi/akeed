export interface IInvoiceReader {
  read(invoiceId: number): Promise<void>;
}
