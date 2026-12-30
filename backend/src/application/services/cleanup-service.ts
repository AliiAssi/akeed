import type { Logger } from '@akeed/shared/logging';
import type { IGuestUsageRepository } from '../../infrastructure/irepositories/iguest-usage-repository.ts';
import type { IInvoiceRepository } from '../../infrastructure/irepositories/iinvoice-repository.ts';
import type { ILoginAttemptRepository } from '../../infrastructure/irepositories/iuser-repository.ts';
import type { IFileStorage } from '../../infrastructure/storage/ifile-storage.ts';
import type { ICleanupService } from '../iservices/icleanup-service.ts';

const DAY = 24 * 3_600_000;
// The names of photos are random and start with 0 to f. One of these a night keeps each run short.
const GROUPS = 16;
/** Normally there are none or a few. More means that something else is wrong, and a photo cannot be brought back. */
export const MOST_PHOTOS = 50;

export class CleanupService implements ICleanupService {
  constructor(
    private readonly loginAttempts: ILoginAttemptRepository,
    private readonly guestUsage: IGuestUsageRepository,
    private readonly invoices: IInvoiceRepository,
    private readonly files: IFileStorage,
    private readonly logger: Logger,
    private readonly now: () => number = Date.now,
  ) {}

  async run(): Promise<void> {
    const yesterday = new Date(this.now() - DAY).toISOString();
    await this.loginAttempts.forgetBefore(yesterday);
    await this.guestUsage.forgetBefore(yesterday.slice(0, 10));
    await this.deletePhotos(yesterday);
  }

  /** A photo stays behind when saving its invoice, or deleting the photo, was cut in the middle. */
  private async deletePhotos(before: string): Promise<void> {
    const group = (Math.floor(this.now() / DAY) % GROUPS).toString(GROUPS);
    const photos = await this.invoices.photosWithoutInvoice(await this.files.savedBefore(group, before));
    if (photos.length > MOST_PHOTOS) {
      this.logger.error('too many photos have no invoice, so the cleanup deleted none', { photos: photos.length });
      return;
    }
    for (const photo of photos) await this.files.delete(photo);
    this.logger.info('cleanup done', { photos: photos.length });
  }
}
