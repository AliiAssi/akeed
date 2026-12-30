import type { NewUserDTO, UserCredentialsDTO, UserDTO } from '../../application/dtos/user-dto.ts';
import type { ILoginAttemptRepository, IUserRepository } from '../irepositories/iuser-repository.ts';

export const USER = 'id, email, name, role, token_version, created_at';

export class UserRepository implements IUserRepository {
  constructor(private readonly db: D1Database) {}

  get(userId: number): Promise<UserDTO | null> {
    return this.db.prepare(`SELECT ${USER} FROM users WHERE id = ?`).bind(userId).first<UserDTO>();
  }

  getByGoogle(googleSub: string): Promise<UserDTO | null> {
    return this.db.prepare(`SELECT ${USER} FROM users WHERE google_sub = ?`).bind(googleSub).first<UserDTO>();
  }

  async getCredentials(email: string): Promise<UserCredentialsDTO | null> {
    const row = await this.db
      .prepare(`SELECT ${USER}, password_hash, google_sub FROM users WHERE email = ?`)
      .bind(email)
      .first<UserDTO & Omit<UserCredentialsDTO, 'user'>>();
    if (!row) return null;
    const { password_hash, google_sub, ...user } = row;
    return { user, password_hash, google_sub };
  }

  // In one batch, which D1 writes completely or not at all.
  async create(user: NewUserDTO): Promise<UserDTO | null> {
    const insert = this.db
      .prepare(
        `INSERT INTO users (email, name, role, password_hash, google_sub) VALUES (?, ?, ?, ?, ?)
         RETURNING ${USER}`,
      )
      .bind(user.email, user.name, user.role, user.password_hash ?? null, user.google_sub ?? null);
    const shop = this.db
      .prepare('INSERT INTO shops (name, owner_id) SELECT ?, id FROM users WHERE email = ?')
      .bind(user.shop_name, user.email);
    try {
      const [created] = await this.db.batch<UserDTO>(user.shop_name === null ? [insert] : [insert, shop]);
      return created?.results[0] ?? null;
    } catch (error) {
      // Also when the same person registers twice at the same moment
      if ((error as Error).message.includes('UNIQUE constraint failed')) return null;
      throw error;
    }
  }

  async moveToGoogle(userId: number, googleSub: string): Promise<UserDTO | null> {
    const [moved] = await this.db.batch<UserDTO>([
      this.db
        .prepare(
          `UPDATE users SET google_sub = ?, password_hash = NULL, token_version = token_version + 1
           WHERE id = ? AND google_sub IS NULL RETURNING ${USER}`,
        )
        .bind(googleSub, userId),
      this.db
        .prepare('DELETE FROM shop_accountants WHERE shop_id IN (SELECT id FROM shops WHERE owner_id = ?)')
        .bind(userId),
    ]);
    return moved?.results[0] ?? null;
  }
}

export class LoginAttemptRepository implements ILoginAttemptRepository {
  constructor(private readonly db: D1Database) {}

  async failures(email: string, since: string): Promise<number> {
    const found = await this.db
      .prepare('SELECT failures FROM login_attempts WHERE email = ? AND since >= ?')
      .bind(email, since)
      .first<number>('failures');
    return found ?? 0;
  }

  async add(email: string, now: string, since: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO login_attempts (email, since, failures) VALUES (?1, ?2, 1)
         ON CONFLICT (email) DO UPDATE SET
           failures = iif(since < ?3, 1, failures + 1),
           since    = iif(since < ?3, ?2, since)`,
      )
      .bind(email, now, since)
      .run();
  }

  async clear(email: string): Promise<void> {
    await this.db.prepare('DELETE FROM login_attempts WHERE email = ?').bind(email).run();
  }

  async forgetBefore(moment: string): Promise<void> {
    await this.db.prepare('DELETE FROM login_attempts WHERE since < ?').bind(moment).run();
  }
}
