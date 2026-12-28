import { Buffer } from 'node:buffer';
import type { Logger } from '@akeed/shared/logging';
import type { Config } from '../../core/config.ts';
import {
  BadFileError, type GuestLimit, GuestLimitError, NotFoundError, type ReadingFailure, ReadingFailedError,
} from '../../core/exceptions.ts';
import type { IGuestUsageRepository } from '../../infrastructure/irepositories/iguest-usage-repository.ts';
import type { GuestDTO, GuestReadingDTO, GuestStatusDTO } from '../dtos/guest-dto.ts';
import type { ReadingDTO } from '../dtos/invoice-dto.ts';
import type { IAIGateway } from '../iservices/iai-gateway.ts';
import type { IGuestService } from '../iservices/iguest-service.ts';
import type { Sample } from './guest/samples.ts';
import { cleanPhoto } from './invoices/photos.ts';
import { parseReading } from './invoices/values.ts';

const HOUR = 3_600_000;
// Google gives a free key its new reads at midnight in California: 07:00 or 08:00 UTC. A guest day
// starts at the later of the two, so that it never starts before the key can read again.
const DAY_STARTS = 8 * HOUR;

type Who = Record<GuestLimit, string>;

/**
 * Trying the tool without an account. The photo and the values are never stored.
 *
 * Three limits a day: per browser, per IP address (a browser can forget its token), and one for all
 * guests together, because everybody shares the same key.
 */
export class GuestService implements IGuestService {
  private readonly limits: Record<GuestLimit, number>;

  constructor(
    private readonly gateway: IAIGateway,
    private readonly usage: IGuestUsageRepository,
    private readonly samples: Record<number, Sample>,
    private readonly config: Config,
    private readonly logger: Logger,
    private readonly now: () => number = Date.now,
  ) {
    this.limits = {
      browser: config.GUEST_READS_PER_BROWSER,
      ip: config.GUEST_READS_PER_IP,
      everybody: config.GUEST_READS_PER_DAY,
    };
  }

  async status(guest: GuestDTO): Promise<GuestStatusDTO> {
    const left = await this.left(await this.who(guest));
    return {
      samples: Object.keys(this.samples).map(Number),
      reads_left: Math.min(left.browser, left.ip),
      reads_per_day: this.limits.browser,
      samples_only: left.everybody === 0,
      resets_at: this.resetsAt(),
    };
  }

  samplePhoto(number: number): Uint8Array {
    return new Uint8Array(this.sample(number).photo);
  }

  async readPhoto(guest: GuestDTO, data: Uint8Array): Promise<GuestReadingDTO> {
    const photo = cleanPhoto(data); // refuses what is no photo before it costs a read
    try {
      return await this.answer(guest, await this.read(guest, photo.data), false);
    } catch (error) {
      const reason = error instanceof ReadingFailedError ? error.reason : null;
      if (reason === 'bad_file') throw new BadFileError('This photo could not be opened. Please send another one');
      if (reason === 'daily_limit') throw new GuestLimitError('everybody', this.resetsAt());
      throw error;
    }
  }

  async readSample(guest: GuestDTO, number: number): Promise<GuestReadingDTO> {
    const sample = this.sample(number);
    try {
      return await this.answer(guest, await this.read(guest, this.samplePhoto(number)), false);
    } catch (error) {
      const noReadsLeft = error instanceof GuestLimitError && error.limit === 'everybody';
      if (!noReadsLeft && !(error instanceof ReadingFailedError)) throw error;
      return this.answer(guest, parseReading(sample.reading), true);
    }
  }

  private sample(number: number): Sample {
    const sample = this.samples[number];
    if (!sample) throw new NotFoundError('There is no such sample');
    return sample;
  }

  private async answer(guest: GuestDTO, { values, flags }: ReadingDTO, saved: boolean): Promise<GuestReadingDTO> {
    return { values, flags, saved, reads_left: (await this.status(guest)).reads_left };
  }

  // Counted before reading, so that many clicks at the same moment cannot pass the limit.
  private async read(guest: GuestDTO, photo: Uint8Array): Promise<ReadingDTO> {
    const day = this.today();
    const who = await this.who(guest);
    await this.take(day, who);
    try {
      return await this.gateway.readInvoice(photo, this.config.GUEST_TIMEOUT_SECONDS);
    } catch (error) {
      if (error instanceof ReadingFailedError) await this.failed(day, who, error.reason);
      throw error;
    }
  }

  private async take(day: string, who: Who): Promise<void> {
    const limits = (Object.keys(who) as GuestLimit[]).map((limit) => [who[limit], this.limits[limit]]);
    const counts = await this.usage.take(day, Object.fromEntries(limits));
    if (!counts) {
      const left = await this.left(who);
      const reached = (Object.keys(who) as GuestLimit[]).find((limit) => left[limit] === 0);
      throw new GuestLimitError(reached ?? 'everybody', this.resetsAt());
    }
    const reads = counts[who.everybody] ?? 0;
    if (reads === 1) await this.usage.forgetBefore(day);
    if (reads === this.limits.everybody) this.logger.warn('guests used all their reads of today', { reads });
  }

  // A failed read is not the guest's fault, so their browser gets it back. The IP address does not,
  // or a broken file could be sent forever. The total only does if no model was asked.
  private async failed(day: string, who: Who, reason: ReadingFailure): Promise<void> {
    const isBadFile = reason === 'bad_file';
    this.logger[isBadFile ? 'info' : 'warn']("a guest's invoice could not be read", { code: reason });
    await this.usage.giveBack(day, isBadFile ? [who.browser, who.everybody] : [who.browser]);
  }

  private async left(who: Who): Promise<Record<GuestLimit, number>> {
    const counts = await this.usage.counts(this.today(), Object.values(who));
    const left = (limit: GuestLimit) => Math.max(0, this.limits[limit] - (counts[who[limit]] ?? 0));
    return { browser: left('browser'), ip: left('ip'), everybody: left('everybody') };
  }

  // The day is part of the hash, so nobody can be followed from one day to the next.
  private async who(guest: GuestDTO): Promise<Who> {
    const text = new TextEncoder();
    const hmac = { name: 'HMAC', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('raw', text.encode(this.config.JWT_SECRET), hmac, false, ['sign']);
    const hashed = async (limit: string, value: string) => {
      const words = text.encode(`guest:${this.today()}:${limit}:${value}`);
      return Buffer.from(await crypto.subtle.sign('HMAC', key, words)).toString('hex');
    };
    return {
      browser: await hashed('browser', guest.browser),
      ip: await hashed('ip', guest.ip),
      everybody: 'everybody',
    };
  }

  private today(): string {
    return new Date(this.now() - DAY_STARTS).toISOString().slice(0, 10);
  }

  private resetsAt(): string {
    return new Date(Date.parse(this.today()) + 24 * HOUR + DAY_STARTS).toISOString();
  }
}
