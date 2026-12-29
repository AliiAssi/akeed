import { useLayoutEffect, useRef, useState } from 'react';
import { Choice, Line } from './base';
import { useLang, useMotion, useSay, type Lang } from './core';
import { DIGITS } from './shapes';

/** The two readings of the big digit: a half turn makes 6 a 9, and ٧ an ٨. */
export const READINGS = { en: { values: ['6', '9'], drawn: ['6', '9'] }, ar: { values: ['7', '8'], drawn: ['٧', '٨'] } };
const TILTED = 75, SIZE = 470;
/** The corners of an outline that uses M, L, H, V and Q. */
function corners(d: string) {
  const at = [0, 0], all: [number, number][] = [];
  for (const [, kind, rest = ''] of d.matchAll(/([MLHVQ])([^A-Z]*)/g))
    (rest.match(/-?[\d.]+/g) ?? []).forEach((n, i) => {
      const y = kind === 'V' || (kind !== 'H' && i % 2);
      at[y ? 1 : 0] = Number(n);
      if (y || kind === 'H') all.push([at[0]!, at[1]!]);
    });
  return all;
}
const CORNERS = { en: corners(DIGITS['6'].d), ar: corners(DIGITS['7'].d) };
/** Turned, and always standing on the line: its lowest point is the bottom of the drawing. */
function place(lang: Lang, angle: number) {
  const r = (angle * Math.PI) / 180, low = Math.max(...CORNERS[lang].map(([x, y]) => x * Math.sin(r) + y * Math.cos(r)));
  return `translate(0 ${(SIZE - low).toFixed(1)}) rotate(${angle.toFixed(2)})`;
}

export interface DigitProps {
  /** Which reading is chosen: it stands upright. */
  chosen?: string;
  /** Which reading the visitor looks at: it leans towards it. */
  near?: string;
  /** Rocks from one reading to the other, once, when the page is ready. */
  rock?: boolean;
}
/** The one big drawing of Akeed. Decoration: the words beside it say the same. */
export function Digit({ chosen, near, rock }: DigitProps) {
  const lang = useLang(), m = useMotion(), g = useRef<SVGGElement>(null), rocked = useRef(!rock);
  const second = READINGS[lang].values[1];
  const angle = chosen ? (chosen === second ? 180 : 0) : near ? (near === second ? 160 : 20) : TILTED;
  const [first] = useState(angle), at = useRef({ angle });
  useLayoutEffect(() => {
    const now = at.current, onUpdate = () => g.current?.setAttribute('transform', place(lang, now.angle));
    if (!m) { now.angle = angle; onUpdate(); return; }
    const t = m.gsap.timeline({ onUpdate });
    if (!rocked.current && angle === TILTED) t.to(now, { angle: 180, duration: 0.6, ease: 'back.out(1.6)' }).to(now, { angle: 0, duration: 0.6, ease: 'back.inOut(1.4)' }).to(now, { angle, duration: 0.5, ease: 'back.out(2)' });
    else t.to(now, chosen ? { angle, duration: 1.1, ease: 'elastic.out(1,.45)' } : { angle, duration: 0.5, ease: 'back.out(1.7)' });
    rocked.current = true;
    return () => { t.kill(); };
  }, [angle, chosen, m]);
  return (
    <svg className="ak-digit" viewBox={`${-SIZE} ${-SIZE} ${SIZE * 2} ${SIZE * 2}`} aria-hidden="true">
      <g ref={g} transform={place(lang, first)}><path d={DIGITS[lang === 'ar' ? '7' : '6'].d} fill="currentColor" /></g>
    </svg>
  );
}

/** The two answers of the big digit. In Arabic they show both writings: 8 and ٨. */
export function DigitAnswers({ value, onChange, onNear }: { value?: string; onChange: (v: string) => void; onNear: (v?: string) => void }) {
  const lang = useLang(), say = useSay(), { values, drawn } = READINGS[lang];
  return (
    <div onPointerOver={(e) => { const x = (e.target as Element).closest('label')?.querySelector('input')?.value; if (x && e.pointerType === 'mouse') onNear(x); }} onPointerLeave={() => onNear()}>
      <Choice kind="answers" label={say('Which digit is it?', 'أي رقم هذا؟')} value={value} onChange={onChange} options={values.map((v, i) => ({ value: v, label: v, note: drawn[i] === v ? undefined : drawn[i] }))} />
    </div>
  );
}

export interface TurningDigitProps { size?: 'hero' | 'side' | 'small'; value?: string; onChange?: (v: string) => void; answers?: boolean }
/** One digit, two readings. It stands on the line. */
export function TurningDigit({ size = 'side', value, onChange, answers = true }: TurningDigitProps) {
  const [own, setOwn] = useState<string>(), [near, setNear] = useState<string>(), v = value ?? own;
  return (
    <div className={`ak-turn ak-turn--${size}`}>
      <Digit chosen={v} near={near} rock />
      <Line state={v ? 'sure' : 'doubt'} height={size === 'hero' ? 64 : size === 'side' ? 40 : 18} weight={size === 'hero' ? 10 : size === 'side' ? 7 : 4} />
      {answers && <DigitAnswers value={v} onNear={setNear} onChange={(x) => { setOwn(x); onChange?.(x); }} />}
    </div>
  );
}
