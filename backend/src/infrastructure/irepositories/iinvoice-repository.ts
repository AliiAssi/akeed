import type { InvoiceChangeDTO, InvoiceDTO, InvoicePageDTO, InvoiceSearchDTO } from '../../application/dtos/invoice-dto.ts';

export interface NewInvoice {
  shop_id: number;
  uploaded_by: number;
  photo_key: string;
  photo_type: string;
  reading_until: string;
  upload_key: string | null;
}

/** An invoice as we saw it: a change is only written if nobody changed it since. */
export type Seen = Pick<InvoiceDTO, 'id' | 'version'>;

export interface IInvoiceRepository {
  /** null: this shop already has an invoice with this upload key. */
  create(invoice: NewInvoice): Promise<number | null>;
  findUpload(shopId: number, key: string): Promise<number | null>;
  /** null if there is none, or if it belongs to a shop that this user may not see. */
  find(invoiceId: number, userId: number): Promise<InvoiceDTO | null>;
  search(shopId: number, search: InvoiceSearchDTO): Promise<InvoicePageDTO>;
  /** false: somebody else changed it first, so nothing was written. */
  update(invoice: Seen, change: InvoiceChangeDTO): Promise<boolean>;
  /** The same, but also false if a copy of it is approved. All in one step, for two people at once. */
  approve(invoice: Seen, approverId: number, now: string): Promise<boolean>;
  approvedCopies(invoiceId: number): Promise<number[]>;
  /** The reader starts now and is done before `until`. null: there is nothing to read. */
  startReading(invoiceId: number, until: string): Promise<(Seen & { photo_key: string | null }) | null>;
  delete(invoice: Seen): Promise<boolean>;
  /** Those of these photos that no invoice has. */
  photosWithoutInvoice(photos: string[]): Promise<string[]>;
}
