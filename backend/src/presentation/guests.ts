import type { Context } from 'hono';
import type { GuestDTO } from '../application/dtos/guest-dto.ts';
import { decodeGuestToken } from '../core/auth.ts';
import { AuthError } from '../core/exceptions.ts';
import type { AppEnv } from './app-env.ts';

/** The browser that this visitor's token stands for, or null. */
export function browserOf(c: Context<AppEnv>): Promise<string | null> {
  return decodeGuestToken(c.req.header('X-Guest-Token') ?? '', c.var.container.resolve('config').JWT_SECRET);
}

export async function guestOf(c: Context<AppEnv>): Promise<GuestDTO> {
  const browser = await browserOf(c);
  if (!browser) throw new AuthError('Ask GET /guest for a guest token first');
  return { browser, ip: ipOf(c) };
}

/** Cloudflare writes this header itself, so a visitor cannot make one up. */
export function ipOf(c: Context<AppEnv>): string {
  return normalIp(c.req.header('CF-Connecting-IP') ?? '');
}

/** One name per connection. A home with IPv6 owns a whole /64, so that counts as one. */
export function normalIp(text: string): string {
  const ip = text.trim().replace(/^::ffff:(?=\d+\.)/i, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip;
  if (!URL.canParse(`http://[${ip}]`)) return 'unknown';
  // The browser's own parser writes every address in one way: 2001:db8::1
  const [start = '', end = ''] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split('::');
  const [before, after] = [start, end].map((half) => half.split(':').filter(Boolean)) as [string[], string[]];
  const groups = [...before, ...Array(8 - before.length - after.length).fill('0'), ...after];
  return `${groups.slice(0, 4).join(':')}::/64`;
}
