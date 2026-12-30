export interface ICleanupService {
  /** Deletes what nobody can see or use any more. Never an invoice, and never the photo of one. */
  run(): Promise<void>;
}
