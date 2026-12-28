import type { Logger } from '@akeed/shared/logging';
import { ReadingFailedError } from '../../core/exceptions.ts';
import type { IInvoiceRepository } from '../../infrastructure/irepositories/iinvoice-repository.ts';
import type { IFileStorage } from '../../infrastructure/storage/ifile-storage.ts';
import type { InvoiceChangeDTO } from '../dtos/invoice-dto.ts';
import type { IAIGateway } from '../iservices/iai-gateway.ts';
import type { IInvoiceReader } from '../iservices/iinvoice-reader.ts';

const TIME_TO_SAVE = 60;

/** Runs from the queue, after the upload is answered: reading takes many seconds. */
export class InvoiceReader implements IInvoiceReader {
  constructor(
    private readonly invoices: IInvoiceRepository,
    private readonly files: IFileStorage,
    private readonly gateway: IAIGateway,
    private readonly seconds: number,
    private readonly logger: Logger,
  ) {}

  async read(invoiceId: number): Promise<void> {
    const until = new Date(Date.now() + (this.seconds + TIME_TO_SAVE) * 1000).toISOString();
    const invoice = await this.invoices.startReading(invoiceId, until);
    if (!invoice) return; // deleted, or the queue brought it twice
    await this.invoices.update(invoice, await this.answer(invoice.id, invoice.photo_key));
  }

  private async answer(id: number, photoKey: string | null): Promise<InvoiceChangeDTO> {
    try {
      const photo = photoKey && (await this.files.read(photoKey));
      if (!photo) throw new ReadingFailedError('photo_missing');
      const { values, flags, model, raw } = await this.gateway.readInvoice(photo, this.seconds);
      const status = flags.length > 0 ? 'needs_check' : 'ready';
      return { status, values, flags, confirmed: [], failure: null, ai_model: model, ai_reading: raw };
    } catch (error) {
      if (!(error instanceof ReadingFailedError)) {
        this.logger.error('unexpected error while reading', { invoice: id, problem: (error as Error).message });
        return { status: 'failed', failure: 'internal_error' };
      }
      // A bad file is the uploader's problem and is shown to them. The rest is ours.
      const level = error.reason === 'bad_file' ? 'info' : 'warn';
      this.logger[level]('an invoice could not be read', { code: error.reason, invoice: id });
      return { status: 'failed', failure: error.reason };
    }
  }
}
