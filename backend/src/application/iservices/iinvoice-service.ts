import type { InvoiceDTO, InvoiceEditDTO, InvoicePageDTO, InvoiceSearchDTO } from '../dtos/invoice-dto.ts';

export interface IInvoiceService {
  /** The same `key` again, because the answer got lost on the way: the same invoice. */
  upload(userId: number, shopId: number, data: Uint8Array, key: string | null): Promise<InvoiceDTO>;
  list(userId: number, shopId: number, search: InvoiceSearchDTO): Promise<InvoicePageDTO>;
  get(userId: number, invoiceId: number): Promise<InvoiceDTO>;
  edit(userId: number, invoiceId: number, edit: InvoiceEditDTO): Promise<InvoiceDTO>;
  approve(userId: number, invoiceId: number): Promise<InvoiceDTO>;
  reopen(userId: number, invoiceId: number): Promise<InvoiceDTO>;
  readAgain(userId: number, invoiceId: number): Promise<InvoiceDTO>;
  photo(userId: number, invoiceId: number): Promise<{ data: Uint8Array; type: string }>;
  deletePhoto(userId: number, invoiceId: number): Promise<InvoiceDTO>;
  delete(userId: number, invoiceId: number): Promise<void>;
}
