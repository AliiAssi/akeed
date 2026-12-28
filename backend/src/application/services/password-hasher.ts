import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import type { IPasswordHasher } from '../iservices/ipassword-hasher.ts';

/**
 * PBKDF2, which Cloudflare has built in: bcrypt takes far more computing time than the free plan
 * allows. The password is first mixed with our secret, so a stolen database alone is not enough to
 * guess it. The rounds are kept with each hash, so they can be raised for new passwords.
 *
 * Kept as pbkdf2-sha256$<rounds>$<salt>$<hash>
 */
export class PasswordHasher implements IPasswordHasher {
  constructor(
    private readonly pepper: string,
    private readonly rounds: number,
  ) {}

  async hash(password: string): Promise<string> {
    const salt = crypto.getRandomValues(Buffer.alloc(16));
    const hash = await this.derive(password, salt, this.rounds);
    return ['pbkdf2-sha256', this.rounds, salt.toString('base64'), hash.toString('base64')].join('$');
  }

  async verify(password: string, stored: string | null): Promise<boolean> {
    const [scheme, rounds, salt, hash] = (stored ?? '').split('$');
    if (scheme !== 'pbkdf2-sha256' || !salt || !hash) {
      await this.hash(password); // as slow as a real one, so nobody can tell which emails exist
      return false;
    }
    const found = await this.derive(password, Buffer.from(salt, 'base64'), Number(rounds));
    return timingSafeEqual(found, Buffer.from(hash, 'base64'));
  }

  private async derive(password: string, salt: Buffer, rounds: number): Promise<Buffer> {
    const text = new TextEncoder();
    const hmac = { name: 'HMAC', hash: 'SHA-256' };
    const pepper = await crypto.subtle.importKey('raw', text.encode(this.pepper), hmac, false, ['sign']);
    const mixed = await crypto.subtle.sign('HMAC', pepper, text.encode(password));
    const key = await crypto.subtle.importKey('raw', mixed, 'PBKDF2', false, ['deriveBits']);
    const how = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds };
    return Buffer.from(await crypto.subtle.deriveBits(how, key, 256));
  }
}
