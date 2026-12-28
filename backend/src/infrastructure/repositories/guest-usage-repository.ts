import type { GuestLimits, IGuestUsageRepository } from '../irepositories/iguest-usage-repository.ts';

type Row = { who: string; reads: number };

export class GuestUsageRepository implements IGuestUsageRepository {
  constructor(private readonly db: D1Database) {}

  // One statement, so many clicks at the same moment cannot pass the limit.
  async take(day: string, limits: GuestLimits): Promise<Record<string, number> | null> {
    const { results } = await this.db
      .prepare(
        `INSERT INTO guest_usage (day, who, reads)
         SELECT ?1, key, 1 FROM json_each(?2)
         WHERE NOT EXISTS (
           SELECT 1 FROM json_each(?2) most
           LEFT JOIN guest_usage used ON used.day = ?1 AND used.who = most.key
           WHERE coalesce(used.reads, 0) >= most.value
         )
         ON CONFLICT (day, who) DO UPDATE SET reads = reads + 1
         RETURNING who, reads`,
      )
      .bind(day, JSON.stringify(limits))
      .all<Row>();
    return results.length ? toRecord(results) : null;
  }

  async giveBack(day: string, whos: string[]): Promise<void> {
    await this.db
      .prepare(
        `UPDATE guest_usage SET reads = reads - 1
         WHERE day = ? AND reads > 0 AND who IN (SELECT value FROM json_each(?))`,
      )
      .bind(day, JSON.stringify(whos))
      .run();
  }

  async counts(day: string, whos: string[]): Promise<Record<string, number>> {
    const { results } = await this.db
      .prepare('SELECT who, reads FROM guest_usage WHERE day = ? AND who IN (SELECT value FROM json_each(?))')
      .bind(day, JSON.stringify(whos))
      .all<Row>();
    return { ...Object.fromEntries(whos.map((who) => [who, 0])), ...toRecord(results) };
  }

  async forgetBefore(day: string): Promise<void> {
    await this.db.prepare('DELETE FROM guest_usage WHERE day < ?').bind(day).run();
  }
}

const toRecord = (rows: Row[]) => Object.fromEntries(rows.map(({ who, reads }) => [who, reads]));
