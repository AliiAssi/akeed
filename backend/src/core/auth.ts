import { sign, verify } from 'hono/jwt';
import type { UserRole } from '../application/dtos/user-dto.ts';
import { AuthError } from './exceptions.ts';

const seconds = () => Math.floor(Date.now() / 1000);

export interface AuthenticatedUser {
  id: number;
  role: UserRole;
  tokenVersion: number;
}

export function createAccessToken(user: AuthenticatedUser, secret: string, minutes: number): Promise<string> {
  const now = seconds();
  const payload = { sub: String(user.id), role: user.role, ver: user.tokenVersion, iat: now, exp: now + minutes * 60 };
  return sign(payload, secret, 'HS256');
}

export async function decodeAccessToken(token: string, secret: string): Promise<AuthenticatedUser> {
  const payload = await decode(token, secret);
  const [id, tokenVersion] = [Number(payload?.sub), Number(payload?.ver)];
  if (!payload || !Number.isInteger(id) || !Number.isInteger(tokenVersion)) throw new AuthError('Please sign in again');
  return { id, role: payload.role as UserRole, tokenVersion };
}

export function createGuestToken(browser: string, secret: string, days = 30): Promise<string> {
  return sign({ guest: browser, exp: seconds() + days * 24 * 3600 }, secret, 'HS256');
}

/** Only recognises a browser, so that its reads can be counted. It opens nothing. */
export async function decodeGuestToken(token: string, secret: string): Promise<string | null> {
  const browser = (await decode(token, secret))?.guest;
  return typeof browser === 'string' ? browser : null;
}

async function decode(token: string, secret: string): Promise<Record<string, unknown> | null> {
  try {
    const payload = await verify(token, secret, 'HS256');
    return payload.exp === undefined ? null : payload;
  } catch {
    return null;
  }
}
