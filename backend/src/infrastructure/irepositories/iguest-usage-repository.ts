/** Who -> the most reads they may have in a day. */
export type GuestLimits = Record<string, number>;

export interface IGuestUsageRepository {
  /** One more read for all of them, or null if one is at its limit: then nothing is counted. */
  take(day: string, limits: GuestLimits): Promise<Record<string, number> | null>;
  giveBack(day: string, whos: string[]): Promise<void>;
  counts(day: string, whos: string[]): Promise<Record<string, number>>;
  forgetBefore(day: string): Promise<void>;
}
