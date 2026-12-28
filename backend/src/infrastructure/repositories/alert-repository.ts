import type { IAlertRepository } from '../irepositories/ialert-repository.ts';

export class AlertRepository implements IAlertRepository {
  constructor(private readonly db: D1Database) {}

  async count(problem: string, now: string, earlier: string): Promise<number | null> {
    const row = await this.db
      .prepare(
        `INSERT INTO alerts (problem, sent_at) VALUES (?1, ?2)
         ON CONFLICT (problem) DO UPDATE SET
           sent_at      = iif(sent_at <= ?3, ?2, sent_at),
           last_repeats = iif(sent_at <= ?3, repeats, last_repeats),
           repeats      = iif(sent_at <= ?3, 0, repeats + 1)
         RETURNING repeats, last_repeats`,
      )
      .bind(problem, now, earlier)
      .first<{ repeats: number; last_repeats: number }>();
    return row && row.repeats === 0 ? row.last_repeats : null;
  }
}
