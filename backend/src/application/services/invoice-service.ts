import type { Logger } from '@akeed/shared/logging';
import {
  ConflictError, InvalidChangeError, MissingValuesError, NotFoundError, OpenQuestionsError,
  PossibleDuplicateError,
} from '../../core/exceptions.ts';
import type { IInvoiceRepository } from '../../infrastructure/irepositories/iinvoice-repository.ts';
import type { IShopRepository } from '../../infrastructure/irepositories/ishop-repository.ts';
import type { IReadQueue } from '../../infrastructure/queue/iread-queue.ts';
import type { IFileStorage } from '../../infrastructure/storage/ifile-storage.ts';
import type {
  InvoiceChangeDTO, InvoiceDTO, InvoiceEditDTO, InvoicePageDTO, InvoiceSearchDTO,
} from '../dtos/invoice-dto.ts';
import type { IInvoiceService } from '../iservices/iinvoice-service.ts';
import { applyEdit, missingValues } from './invoices/checks.ts';
import { cleanPhoto } from './invoices/photos.ts';

/** Cloudflare keeps a photo in the queue for a day at most. */
const IN_A_DAY = () => new Date(Date.now() + 24 * 3_600_000).toISOString();
const TRIES = 5;

export class InvoiceService implements IInvoiceService {
  constructor(
    private readonly invoices: IInvoiceRepository,
    private readonly shops: IShopRepository,
    private readonly files: IFileStorage,
    private readonly queue: IReadQueue,
    private readonly logger: Logger,
  ) {}

  async upload(userId: number, shopId: number, data: Uint8Array, key: string | null): Promise<InvoiceDTO> {
    await this.checkShop(userId, shopId);
    const before = key && (await this.invoices.findUpload(shopId, key));
    if (before) return this.get(userId, before);
    const photo = cleanPhoto(data);
    const file = await this.files.save(photo.data);
    const id = await this.invoices.create({
      shop_id: shopId,
      uploaded_by: userId,
      photo_key: file,
      photo_type: photo.type,
      reading_until: IN_A_DAY(),
      upload_key: key,
    });
    if (id) return this.send(userId, id);
    await this.deleteFile(file); // the same photo came twice at the same moment, the other one was first
    return this.get(userId, (await this.invoices.findUpload(shopId, key as string)) as number);
  }

  async list(userId: number, shopId: number, search: InvoiceSearchDTO): Promise<InvoicePageDTO> {
    await this.checkShop(userId, shopId);
    return this.invoices.search(shopId, search);
  }

  // 404 and not 403, so the ids of other shops' invoices don't leak.
  async get(userId: number, invoiceId: number): Promise<InvoiceDTO> {
    const invoice = await this.invoices.find(invoiceId, userId);
    if (!invoice) throw new NotFoundError('Invoice not found');
    return invoice;
  }

  async edit(userId: number, invoiceId: number, edit: InvoiceEditDTO): Promise<InvoiceDTO> {
    return this.change(userId, invoiceId, (invoice) => {
      mustBeOpen(invoice);
      const change: InvoiceChangeDTO = {};
      if (Object.keys(edit.changes).length > 0 || edit.confirm.length > 0) {
        const state = applyEdit(invoice, { ...invoice.values, ...edit.changes }, edit.confirm);
        Object.assign(change, state, { status: state.flags.length > 0 ? 'needs_check' : 'ready', failure: null });
      }
      if (edit.not_duplicate_of.length > 0) {
        // Only what the person was shown: a copy that arrives later is a new question.
        const unknown = edit.not_duplicate_of.filter((id) => !invoice.possible_duplicate_of.includes(id));
        if (unknown.length > 0) throw new InvalidChangeError('These do not look like duplicates', unknown);
        change.not_duplicate_of = [...new Set([...invoice.not_duplicate_of, ...edit.not_duplicate_of])];
      }
      return change;
    });
  }

  // The promise of the product: nothing in doubt is ever saved without a person deciding.
  async approve(userId: number, invoiceId: number): Promise<InvoiceDTO> {
    for (let tries = 0; tries < TRIES; tries++) {
      const invoice = await this.get(userId, invoiceId);
      if (invoice.status === 'failed') {
        throw new ConflictError('This invoice was not read yet: read it again or type its values');
      }
      mustBeOpen(invoice);
      if (invoice.flags.length > 0) throw new OpenQuestionsError(invoice.flags.map((flag) => flag.part));
      const missing = missingValues(invoice.values);
      if (missing.length > 0) throw new MissingValuesError(missing);

      if (await this.invoices.approve(invoice, userId, new Date().toISOString())) {
        this.logger.info('an invoice was approved', { invoice: invoiceId, user: userId });
        return this.get(userId, invoiceId);
      }
      const copies = await this.invoices.approvedCopies(invoiceId);
      if (copies.length > 0) throw new PossibleDuplicateError(copies);
    }
    throw busy();
  }

  async reopen(userId: number, invoiceId: number): Promise<InvoiceDTO> {
    const reopened = await this.change(userId, invoiceId, (invoice) => {
      if (invoice.status !== 'approved') throw new ConflictError('Only an approved invoice can be reopened');
      return { status: 'ready', approver_id: null, approved_at: null };
    });
    this.logger.info('an invoice was reopened', { invoice: invoiceId, user: userId });
    return reopened;
  }

  // Only after a failure, so that it can never wipe what a person already checked.
  async readAgain(userId: number, invoiceId: number): Promise<InvoiceDTO> {
    await this.change(userId, invoiceId, (invoice) => {
      if (invoice.status !== 'failed') {
        throw new ConflictError('Only an invoice that could not be read can be read again');
      }
      if (!invoice.photo_key) throw new ConflictError('The photo of this invoice was deleted');
      return { status: 'reading', failure: null, reading_until: IN_A_DAY() };
    });
    return this.send(userId, invoiceId);
  }

  async photo(userId: number, invoiceId: number): Promise<{ data: Uint8Array; type: string }> {
    const invoice = await this.get(userId, invoiceId);
    const data = invoice.photo_key && (await this.files.read(invoice.photo_key));
    if (!data || !invoice.photo_type) throw new NotFoundError('This invoice has no photo');
    return { data, type: invoice.photo_type };
  }

  async deletePhoto(userId: number, invoiceId: number): Promise<InvoiceDTO> {
    let key: string | null = null;
    const changed = await this.change(userId, invoiceId, (invoice) => {
      if (invoice.status === 'reading') throw new ConflictError('This invoice is being read right now');
      key = invoice.photo_key;
      return { photo_key: null, photo_type: null };
    });
    await this.deleteFile(key);
    return changed;
  }

  async delete(userId: number, invoiceId: number): Promise<void> {
    for (let tries = 0; tries < TRIES; tries++) {
      const invoice = await this.get(userId, invoiceId);
      mustBeOpen(invoice);
      if (await this.invoices.delete(invoice)) return this.deleteFile(invoice.photo_key);
    }
    throw busy();
  }

  // Two people can work on one invoice. If it changed since we looked, look again and decide again.
  private async change(
    userId: number, invoiceId: number, decide: (invoice: InvoiceDTO) => InvoiceChangeDTO,
  ): Promise<InvoiceDTO> {
    for (let tries = 0; tries < TRIES; tries++) {
      const invoice = await this.get(userId, invoiceId);
      const change = decide(invoice);
      if (Object.keys(change).length === 0) return invoice;
      if (await this.invoices.update(invoice, change)) return this.get(userId, invoiceId);
    }
    throw busy();
  }

  /** To the AI. If the queue is full or down, the photo stays and can be read again later. */
  private async send(userId: number, invoiceId: number): Promise<InvoiceDTO> {
    try {
      await this.queue.add(invoiceId);
    } catch (error) {
      this.logger.error('the queue refused an invoice', { invoice: invoiceId, problem: (error as Error).message });
      return this.change(userId, invoiceId, () => ({ status: 'failed', failure: 'internal_error' }));
    }
    return this.get(userId, invoiceId);
  }

  // The invoice is already gone, so the person is done. A photo left behind is for us to clean up.
  private async deleteFile(key: string | null): Promise<void> {
    try {
      if (key) await this.files.delete(key);
    } catch (error) {
      this.logger.error('a photo could not be deleted', { photo: key, problem: (error as Error).message });
    }
  }

  private async checkShop(userId: number, shopId: number): Promise<void> {
    if (!(await this.shops.getForUser(shopId, userId))) throw new NotFoundError('Shop not found');
  }
}

const busy = () => new ConflictError('Somebody else is changing this invoice, please try again');

function mustBeOpen(invoice: InvoiceDTO): void {
  if (invoice.status === 'reading') throw new ConflictError('This invoice is being read right now');
  if (invoice.status === 'approved') throw new ConflictError('This invoice is approved: reopen it first');
}
