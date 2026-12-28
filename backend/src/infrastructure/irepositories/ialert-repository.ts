export interface IAlertRepository {
  /**
   * Counts this problem. null if it was already sent after `earlier`, otherwise how often it came
   * back since the last time it was sent: send it now.
   */
  count(problem: string, now: string, earlier: string): Promise<number | null>;
}
