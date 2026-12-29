import { useSyncExternalStore } from 'react';
import type { SignedIn, User } from './api';

/** Who is signed in on this device. */
export interface Session { token: string; user: User; until: number }

const KEY = 'akeed-session', listeners = new Set<() => void>();
let text: string | null = null, now: Session | null = null;

export function session(): Session | null {
  let kept = text;
  try { kept = localStorage.getItem(KEY); } catch { /* private window: signed in until the page closes */ }
  if (kept !== text) { text = kept; try { now = kept ? (JSON.parse(kept) as Session) : null; } catch { now = null; } }
  return now && now.until > Date.now() ? now : null;
}
function put(next: Session | null) {
  now = next;
  text = next && JSON.stringify(next);
  try { if (text) localStorage.setItem(KEY, text); else localStorage.removeItem(KEY); } catch { /* private window */ }
  listeners.forEach((on) => on());
}
export const enter = ({ access_token, expires_in, user }: SignedIn) => put({ token: access_token, user, until: Date.now() + expires_in * 1000 });
let ended = false;
/** `itEnded`: not by the person. "Sign in" then says why it asks again. */
export const leave = (itEnded = false) => { ended = itEnded; put(null); };
export const hasEnded = () => ended;

const subscribe = (on: () => void) => {
  listeners.add(on);
  addEventListener('storage', on); // signed in or out in another tab
  return () => { listeners.delete(on); removeEventListener('storage', on); };
};
/** null: nobody. undefined: not known yet, in the ready HTML files. */
export const useSession = () => useSyncExternalStore<Session | null | undefined>(subscribe, session, () => undefined);
