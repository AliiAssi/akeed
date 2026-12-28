import type { FlagDTO, ValuesDTO } from './invoice-dto.ts';

/** Someone trying the tool without an account. */
export interface GuestDTO {
  browser: string;
  ip: string;
}

export interface GuestStatusDTO {
  samples: number[];
  reads_left: number;
  reads_per_day: number;
  /** Guests used up today's reads: samples still show a saved reading, own photos must wait. */
  samples_only: boolean;
  resets_at: string;
}

/** Shown once and never stored. */
export interface GuestReadingDTO {
  values: ValuesDTO;
  flags: FlagDTO[];
  /** true: not read just now, but the reading we kept of this sample. */
  saved: boolean;
  reads_left: number;
}
