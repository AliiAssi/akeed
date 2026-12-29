import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { refusedParts, wrongParts } from '../app/account/check';
import Inside from '../app/account/inside';
import SignIn from '../app/account/sign-in';
import SignUp from '../app/account/sign-up';
import type { SignedIn } from '../app/api';
import { enter, leave, session } from '../app/session';
import { LangProvider, type Lang } from '../app/ui/core';

const page = (Page: ComponentType, lang: Lang, at = '/') => renderToStaticMarkup(<MemoryRouter initialEntries={[at]}><LangProvider value={lang}><Page /></LangProvider></MemoryRouter>);

test('the ready HTML files have the form and the question in both languages', () => {
  expect(page(SignIn, 'en')).toContain('Sign in</h1>');
  expect(page(SignIn, 'ar')).toContain('autoComplete="current-password"');
  expect(page(SignUp, 'en')).toContain('href="/en/sign-up/?role=shop"');
  expect(page(SignUp, 'ar')).toContain('من أنت؟</h1>');
  expect(page(Inside, 'en')).not.toContain('<h1'); // nobody is known yet
});

test('a new account needs a whole email and 8 characters, a sign-in only something', () => {
  const all = ['shop_name', 'name', 'email', 'password'] as const;
  expect(wrongParts([...all], {}, true)).toEqual(all);
  expect(wrongParts([...all], { shop_name: 'دكان', name: ' ', email: 'rima@example', password: '1234567 ' }, true)).toEqual(['name', 'email', 'password']);
  expect(wrongParts([...all], { shop_name: 'دكان', name: 'ريما', email: ' rima@example.com ', password: '12345678' }, true)).toEqual([]);
  expect(wrongParts(['email', 'password'], { email: 'rima@example.com', password: 'x' }, false)).toEqual([]);
});

test('the fields that the server refused', () => {
  expect(refusedParts([{ loc: ['body', 'email'] }, { loc: ['body', 'role'] }, { loc: ['body'] }])).toEqual(['email']);
  expect(refusedParts(undefined)).toEqual([]);
  expect(refusedParts({ limit: 'ip' })).toEqual([]);
});

const answer: SignedIn = { access_token: 't', expires_in: 60, password_removed: false, user: { id: 1, email: 'rima@example.com', name: 'Rima', role: 'accountant', created_at: '' } };
beforeEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

test('a sign-in is kept, ends at its time, and is forgotten after signing out', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.useFakeTimers();
  enter(answer);
  expect(session()?.token).toBe('t');
  expect(session()).toBe(session()); // the same object, or React would draw for ever
  vi.advanceTimersByTime(61_000);
  expect(session()).toBeNull();
  enter(answer); leave();
  expect([session(), kept.size]).toEqual([null, 0]);
  kept.set('akeed-session', '{broken');
  expect(session()).toBeNull();
});

test('a private window that keeps nothing still signs in until it closes', () => {
  const no = () => { throw new Error('denied'); };
  vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
  enter(answer);
  expect(session()?.user.name).toBe('Rima');
  leave();
  expect(session()).toBeNull();
});
