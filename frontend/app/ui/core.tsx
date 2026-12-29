import { westernDigits } from '@akeed/shared/text';
import type * as React from 'react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

export type Lang = 'ar' | 'en';
const LangContext = createContext<Lang>('en');
export const useLang = () => useContext(LangContext);

export const LangProvider = LangContext.Provider;

/** Picks the text of the current language: say('Save', 'حفظ'). */
export function useSay() {
  const lang = useLang();
  return <T,>(en: T, ar: T): T => (lang === 'ar' ? ar : en);
}

/** Arabic has six plural forms. Give the ones that differ; the number is put in place of #. */
export function plural(lang: Lang, n: number, forms: { en: [string, string]; ar: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string } }) {
  const text = lang === 'en' ? forms.en[n === 1 ? 0 : 1] : forms.ar[new Intl.PluralRules('ar').select(n)] ?? forms.ar.other;
  return text.replace('#', String(n));
}

const LESS = '(prefers-reduced-motion: reduce)';
/** True while the screen is like this: useMedia('(min-width: 1024px)'). */
export const useMedia = (query: string) => useSyncExternalStore(useCallback((on: () => void) => { const m = matchMedia(query); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, [query]), () => matchMedia(query).matches, () => false);
/** True while the person asks for less motion. */
export const useStill = () => useMedia(LESS);

type Motion = typeof import('./motion');
let motion: Motion | null = null;
let loading: Promise<Motion> | undefined;
const pageIsVisible = () => new Promise<void>((go) => {
  const soon = () => ('requestIdleCallback' in window ? requestIdleCallback(() => go(), { timeout: 1500 }) : setTimeout(go, 200));
  if (document.readyState === 'complete') soon(); else addEventListener('load', soon, { once: true });
});
/** GSAP and React Bits, loaded after the page is visible. null until then, and always null with less motion. */
export function useMotion() {
  const still = useStill(), [m, set] = useState<Motion | null>(motion);
  useEffect(() => {
    if (still || m) return;
    let here = true;
    (loading ??= pageIsVisible().then(() => import('./motion')))
      .then((x) => { motion = x; if (here) set(x); })
      .catch(() => { loading = undefined; }); // without it the page is still and complete
    return () => { here = false; };
  }, [still, m]);
  return still ? null : m;
}

export function useWidth(ref: React.RefObject<Element | null>, fixed?: number) {
  const [w, set] = useState(fixed ?? 0);
  useLayoutEffect(() => {
    if (fixed || !ref.current) return;
    set(Math.round(ref.current.getBoundingClientRect().width));
    const o = new ResizeObserver(([e]) => set(Math.round(e.contentRect.width)));
    o.observe(ref.current);
    return () => o.disconnect();
  }, [fixed, ref]);
  return fixed ?? w;
}

// ---- numbers: always from text, never from JavaScript numbers ----
const parts = (v: string) => /^(-?)(\d+)(?:\.(\d+))?$/.exec(v.trim());
const units = (v: string): [bigint, number] => { const m = parts(v)!; return [BigInt(m[1] + m[2] + (m[3] ?? '')), (m[3] ?? '').length]; };
const fromUnits = (n: bigint, d: number) => {
  const s = (n < 0n ? -n : n).toString().padStart(d + 1, '0');
  const f = d ? s.slice(-d).replace(/0+$/, '') : '';
  return (n < 0n ? '-' : '') + s.slice(0, s.length - d) + (f ? '.' + f : '');
};
export const isNumber = (v?: string | null): v is string => !!v && !!parts(v);
export const times = (a: string, b: string) => { const [x, i] = units(a), [y, j] = units(b); return fromUnits(x * y, i + j); };
export const plus = (list: string[], sign = 1n) => {
  const d = Math.max(0, ...list.map((v) => units(v)[1]));
  return fromUnits(list.reduce((s, v) => { const [n, k] = units(v); return s + n * 10n ** BigInt(d - k); }, 0n) * sign, d);
};
export const same = (a: string, b: string) => isNumber(a) && isNumber(b) && plus([a]) === plus([b]);
/** ١٢٣ and 123, with or without marks for thousands, to plain 123.45. In Lebanon 16,50 is often 16.50. */
export function clean(typed: string) {
  let v = westernDigits(typed).replace(/[٬\s]/g, '').replaceAll('٫', '.').replace('−', '-');
  if (/^[+-]?\d*,(\d{1,2}|\d{4})$/.test(v)) v = v.replace(',', '.'); // three digits after it: thousands
  if (v.split('.').length > 2) v = v.replaceAll('.', ''); // 14.901.750
  return v.replaceAll(',', '');
}
export const arabicDigits = (v: string) => v.replace(/\d/g, (c) => String.fromCharCode(0x660 + +c)).replace('.', '٫');

export function formatNumber(v: string, min = 2) {
  const m = parts(v);
  if (!m) return '–';
  return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (min || m[3] ? '.' + (m[3] ?? '').padEnd(min, '0') : '');
}

// ---- the wave ----
export function wavePath(w: number, y: number, amp: number, waves: number, phase: number, from = 0) {
  const N = Math.round(Math.max(24, Math.min(w / 3, Math.max(140, w / 5))));
  let s = '';
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    s += (i ? 'L' : 'M') + (from + t * w).toFixed(1) + ' ' + (y + amp * Math.sin(Math.PI * t) ** 0.6 * Math.sin(t * waves * 2 * Math.PI + phase)).toFixed(2);
  }
  return s;
}
export function wordPath(W: any, { d = 0, amp = 0, phase = 0, waves = 2 }) {
  const N = 90;
  const room = Math.min(1, d / 260); // no wave before there is a line to wave
  const off = (t: number) => room * amp * Math.sin(t * Math.PI) ** 0.7 * Math.sin(t * waves * Math.PI * 2 + phase);
  let s = '';
  for (const c of W.c) {
    for (const p of c) {
      if (p[0] === 'S') {
        const i = p[1], [a, b] = W.cuts[i], L = a + i * d, R = b + (i + 1) * d;
        for (let j = 0; j <= N; j++) { const t = p[2] > 0 ? j / N : 1 - j / N; s += 'L' + (L + (R - L) * t).toFixed(1) + ' ' + (-(p[3] + off(t))).toFixed(1); }
      } else {
        const k = p[p.length - 1] * d;
        s += p[0];
        for (let i = 1; i < p.length - 1; i += 2) s += (p[i] + k).toFixed(1) + ' ' + (-p[i + 1]).toFixed(1) + ' ';
      }
    }
    s += 'Z';
  }
  return s;
}

/** 2027-01-14 as 14/01/2027, and in words. */
export const shortDate = (iso: string) => iso.split('-').reverse().join('/');
export const longDate = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
