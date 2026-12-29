import type { ShopDTO, ShopMonthDTO } from '../../application/dtos/shop-dto.ts';
import type { UserDTO } from '../../application/dtos/user-dto.ts';
import type { IShopRepository } from '../irepositories/ishop-repository.ts';
import { USER } from './user-repository.ts';

/** The shops a user may see: their own, and those that chose them as accountant. */
export const shopsOf = (user: string) =>
  `(SELECT id FROM shops WHERE owner_id = ${user}
    UNION ALL SELECT shop_id FROM shop_accountants WHERE user_id = ${user})`;

const STATUSES = ['approved', 'ready', 'needs_check', 'failed', 'reading'];

export class ShopRepository implements IShopRepository {
  constructor(private readonly db: D1Database) {}

  getForUser(shopId: number, userId: number): Promise<ShopDTO | null> {
    return this.db
      .prepare(`SELECT id, name, owner_id FROM shops WHERE id = ?1 AND id IN ${shopsOf('?2')}`)
      .bind(shopId, userId)
      .first<ShopDTO>();
  }

  async listForUser(userId: number, month: string): Promise<ShopMonthDTO[]> {
    const { results } = await this.db
      .prepare(
        `SELECT s.id, s.name, count(i.id) AS received,
                ${STATUSES.map((status) => `count(i.id) FILTER (WHERE i.status = '${status}') AS ${status}`).join()}
         FROM shops s LEFT JOIN invoices i ON i.shop_id = s.id AND i.month = ?2
         WHERE s.id IN ${shopsOf('?1')} GROUP BY s.id ORDER BY s.name, s.id`,
      )
      .bind(userId, month)
      .all<ShopMonthDTO>();
    return results;
  }

  async listAccountants(shopId: number): Promise<UserDTO[]> {
    const { results } = await this.db
      .prepare(
        `SELECT ${USER} FROM users WHERE id IN (SELECT user_id FROM shop_accountants WHERE shop_id = ?)
         ORDER BY name, id`,
      )
      .bind(shopId)
      .all<UserDTO>();
    return results;
  }

  async addAccountant(shopId: number, userId: number): Promise<void> {
    await this.db
      .prepare('INSERT INTO shop_accountants (shop_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING')
      .bind(shopId, userId)
      .run();
  }

  async removeAccountant(shopId: number, userId: number): Promise<boolean> {
    const { meta } = await this.db
      .prepare('DELETE FROM shop_accountants WHERE shop_id = ? AND user_id = ?')
      .bind(shopId, userId)
      .run();
    return meta.changes > 0;
  }
}
