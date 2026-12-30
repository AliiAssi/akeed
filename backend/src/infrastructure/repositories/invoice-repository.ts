import type {
  InvoiceChangeDTO, InvoiceDTO, InvoicePageDTO, InvoiceSearchDTO, ValuesDTO,
} from '../../application/dtos/invoice-dto.ts';
import { emptyValues, nameKey, numberKey } from '../../application/services/invoices/values.ts';
import type { IInvoiceRepository, NewInvoice, Seen } from '../irepositories/iinvoice-repository.ts';
import { shopsOf } from './shop-repository.ts';

/** The same total, and either the same number or the same supplier on the same day. */
const looksLike = (a: string, b: string) => `(
  ${b}.shop_id = ${a}.shop_id AND ${b}.id <> ${a}.id
  AND ${b}.total = ${a}.total AND ${b}.currency = ${a}.currency
  AND (${b}.number_key = ${a}.number_key OR (${b}.name_key = ${a}.name_key AND ${b}.date = ${a}.date))
  AND ${b}.id NOT IN (SELECT value FROM json_each(${a}.not_duplicate_of))
  AND ${a}.id NOT IN (SELECT value FROM json_each(${b}.not_duplicate_of)))`;

const SELECT = `
  SELECT i.id, i.shop_id, i.status, i.failure, i.photo_key, i.photo_type, i.content, i.flags, i.confirmed,
         i.not_duplicate_of, i.approved_at, i.created_at, i.version, u.name AS approved_by,
         (SELECT json_group_array(b.id) FROM invoices b WHERE ${looksLike('i', 'b')}) AS copies
  FROM invoices i LEFT JOIN users u ON u.id = i.approver_id`;

type JsonColumn = 'flags' | 'confirmed' | 'not_duplicate_of';
type Row = Omit<InvoiceDTO, 'values' | 'possible_duplicate_of' | JsonColumn> &
  Record<JsonColumn | 'content' | 'copies', string>;

export class InvoiceRepository implements IInvoiceRepository {
  constructor(private readonly db: D1Database) {}

  async create(invoice: NewInvoice): Promise<number | null> {
    const row = { ...invoice, status: 'reading', content: JSON.stringify(emptyValues()) };
    const names = Object.keys(row);
    return this.db
      .prepare(
        `INSERT INTO invoices (${names.join()}) VALUES (${names.map(() => '?').join()})
         ON CONFLICT (shop_id, upload_key) WHERE upload_key IS NOT NULL DO NOTHING RETURNING id`,
      )
      .bind(...Object.values(row))
      .first<number>('id');
  }

  findUpload(shopId: number, key: string): Promise<number | null> {
    return this.db
      .prepare('SELECT id FROM invoices WHERE shop_id = ? AND upload_key = ?')
      .bind(shopId, key)
      .first<number>('id');
  }

  async find(invoiceId: number, userId: number): Promise<InvoiceDTO | null> {
    const [, found] = await this.db.batch<Row>([
      this.failInterrupted('id', invoiceId),
      this.db.prepare(`${SELECT} WHERE i.id = ?1 AND i.shop_id IN ${shopsOf('?2')}`).bind(invoiceId, userId),
    ]);
    const row = found?.results[0];
    return row ? toDTO(row) : null;
  }

  async search(shopId: number, { month, status, page, page_size }: InvoiceSearchDTO): Promise<InvoicePageDTO> {
    const where = [
      'WHERE i.shop_id = ?',
      month && 'AND i.month = ?',
      status && 'AND i.status IN (SELECT value FROM json_each(?))',
    ].filter(Boolean).join(' ');
    const values = [shopId, month, status && JSON.stringify(status)].filter((value) => value !== undefined);
    const [, count, found] = await this.db.batch<Row & { total: number }>([
      this.failInterrupted('shop_id', shopId),
      this.db.prepare(`SELECT count(*) AS total FROM invoices i ${where}`).bind(...values),
      this.db
        .prepare(`${SELECT} ${where} ORDER BY i.date IS NULL, i.date, i.id LIMIT ? OFFSET ?`)
        .bind(...values, page_size, (page - 1) * page_size),
    ]);
    return { items: (found?.results ?? []).map(toDTO), total: count?.results[0]?.total ?? 0 };
  }

  async update(invoice: Seen, change: InvoiceChangeDTO): Promise<boolean> {
    return this.write(invoice, change);
  }

  async approve(invoice: Seen, approverId: number, now: string): Promise<boolean> {
    const change = { status: 'approved', failure: null, approver_id: approverId, approved_at: now } as const;
    return this.write(invoice, change, `AND NOT EXISTS (${this.approvedCopiesOf('invoices')})`);
  }

  async approvedCopies(invoiceId: number): Promise<number[]> {
    const { results } = await this.db
      .prepare(`SELECT copy.id FROM invoices i JOIN invoices copy ON copy.id IN (${this.approvedCopiesOf('i')})
                WHERE i.id = ? ORDER BY copy.id`)
      .bind(invoiceId)
      .all<{ id: number }>();
    return results.map(({ id }) => id);
  }

  async startReading(invoiceId: number, until: string): Promise<(Seen & { photo_key: string | null }) | null> {
    return this.db
      .prepare(
        `UPDATE invoices SET reading_until = ?, version = version + 1 WHERE id = ? AND status = 'reading'
         RETURNING id, version, photo_key`,
      )
      .bind(until, invoiceId)
      .first<Seen & { photo_key: string | null }>();
  }

  async delete(invoice: Seen): Promise<boolean> {
    const { meta } = await this.db
      .prepare('DELETE FROM invoices WHERE id = ? AND version = ?')
      .bind(invoice.id, invoice.version)
      .run();
    return meta.changes > 0;
  }

  async photosWithoutInvoice(photos: string[]): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        `SELECT value AS photo FROM json_each(?)
         WHERE value NOT IN (SELECT photo_key FROM invoices WHERE photo_key IS NOT NULL)`,
      )
      .bind(JSON.stringify(photos))
      .all<{ photo: string }>();
    return results.map(({ photo }) => photo);
  }

  private async write(invoice: Seen, change: InvoiceChangeDTO, condition = ''): Promise<boolean> {
    const columns = toColumns(change);
    const names = Object.keys(columns).map((name) => `${name} = ?, `);
    const { meta } = await this.db
      .prepare(
        `UPDATE invoices SET ${names.join('')} updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1
         WHERE id = ? AND version = ? ${condition}`,
      )
      .bind(...Object.values(columns), invoice.id, invoice.version)
      .run();
    return meta.changes > 0;
  }

  private approvedCopiesOf(invoice: string): string {
    return `SELECT b.id FROM invoices b WHERE b.status = 'approved' AND ${looksLike(invoice, 'b')}`;
  }

  // When a read stops in the middle, nobody would ever finish it. So we notice it when somebody
  // looks, and need no job for it that runs all day.
  private failInterrupted(column: 'id' | 'shop_id', value: number): D1PreparedStatement {
    return this.db
      .prepare(
        `UPDATE invoices SET status = 'failed', failure = 'interrupted', version = version + 1
         WHERE ${column} = ? AND status = 'reading' AND reading_until < ?`,
      )
      .bind(value, new Date().toISOString());
  }
}

function toDTO({ content, copies, flags, confirmed, not_duplicate_of, ...row }: Row): InvoiceDTO {
  return {
    ...row,
    values: JSON.parse(content) as ValuesDTO,
    flags: JSON.parse(flags),
    confirmed: JSON.parse(confirmed),
    not_duplicate_of: JSON.parse(not_duplicate_of),
    possible_duplicate_of: (JSON.parse(copies) as number[]).sort((a, b) => a - b),
  };
}

function toColumns({ values, ...change }: InvoiceChangeDTO): Record<string, string | number | null> {
  const columns: Record<string, unknown> = { ...change };
  if (values) {
    columns.content = values;
    columns.number_key = numberKey(values.invoice_number);
    columns.name_key = nameKey(values.supplier);
  }
  const isJson = (value: unknown) => typeof value === 'object' && value !== null;
  return Object.fromEntries(
    Object.entries(columns).map(([name, value]) => [name, isJson(value) ? JSON.stringify(value) : value]),
  ) as Record<string, string | number | null>;
}
