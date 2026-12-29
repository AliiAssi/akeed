import type * as React from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLang, useMotion, useSay, useStill, useWidth, wavePath, wordPath, formatNumber, clean, arabicDigits, type Lang } from './core';
import { WORDS } from './shapes';

// ---------------------------------------------------------------- Line
export type LineState = 'sure' | 'ready' | 'doubt' | 'reading' | 'broken';
export interface LineProps { state?: LineState; length?: number; height?: number; weight?: number; label?: string; className?: string }
/** Straight is sure, a wave is not sure. The one idea everything in Akeed is built on. */
export function Line({ state = 'sure', length, height = 18, weight = 5, label, className = '' }: LineProps) {
  const svg = useRef<SVGSVGElement>(null), path = useRef<SVGPathElement>(null);
  const measured = useWidth(svg, length), still = useStill();
  const W = measured || 320; // until the page is measured, one drawing of 320 is stretched
  const inset = weight / 2 + 0.5, w = Math.max(0, W - inset * 2), y = height / 2;
  const full = state === 'doubt' ? height / 2 - weight / 2 - 0.5 : state === 'reading' ? (height / 2 - weight / 2) * 0.62 : 0;
  const waves = Math.max(2, Math.round(w / (height * 1.6)));
  const now = useRef({ a: full, v: 0, ph: 0, first: true });
  const shape = (a: number, ph: number) => (state === 'broken' ? `M${inset} ${y}H${inset + w * 0.36}M${inset + w * 0.64} ${y}H${inset + w}` : a ? wavePath(w, y, a, waves, ph, inset) : `M${inset} ${y}H${inset + w}`);
  useLayoutEffect(() => {
    if (!measured || !path.current) return;
    const s = now.current;
    const draw = () => path.current?.setAttribute('d', shape(s.a, s.ph));
    const appear = state === 'doubt' && s.first;
    s.first = false;
    if (still || (s.a === full && state !== 'reading' && !appear)) { s.a = full; s.ph = 0; draw(); return; }
    let raf = 0, last = 0, moved = 0;
    // a pulled string: goes too far, comes back, stops
    const step = (t: number) => {
      const dt = Math.min(0.032, last ? (t - last) / 1000 : 0.016);
      last = t; moved += dt;
      s.v += ((full - s.a) * 420 - s.v * 11) * dt;
      s.a += s.v * dt;
      if (state === 'reading') s.ph -= dt * 6;
      else if (state === 'doubt' && moved < 1.2) s.ph = -6 * Math.PI * (1 - (1 - moved / 1.2) ** 3);
      const moving = state === 'reading' || Math.abs(full - s.a) > 0.05 || Math.abs(s.v) > 0.5 || (state === 'doubt' && moved < 1.2);
      if (!moving) { s.a = full; s.v = 0; s.ph = 0; }
      draw();
      if (moving) raf = requestAnimationFrame(step);
    };
    draw();
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [state, measured, height, weight, still]);
  const stretch = measured ? {} : { viewBox: `0 0 ${W} ${height}`, preserveAspectRatio: 'none' }, thin = measured ? undefined : 'non-scaling-stroke';
  return (
    <svg ref={svg} className={`ak-line ak-line--${state} ${className}`} width={length ?? '100%'} height={height} {...stretch} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path ref={path} d={shape(full, 0)} vectorEffect={thin} fill="none" stroke="currentColor" strokeWidth={state === 'ready' ? weight * 0.6 : weight} strokeLinecap="round" strokeLinejoin="round" />
      {state === 'sure' && <path d={`M${inset} ${y - height * 0.32}V${y + height * 0.32}M${inset + w} ${y - height * 0.32}V${y + height * 0.32}`} vectorEffect={thin} stroke="currentColor" strokeWidth={weight} strokeLinecap="round" />}
    </svg>
  );
}

// ---------------------------------------------------------------- Icon
const I: Record<string, string> = {
  back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', check: 'M4 12.5l5 5L20 6.5', close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  camera: 'M3 8.5a2 2 0 012-2h2.5L9 4h6l1.5 2.5H19a2 2 0 012 2V18a2 2 0 01-2 2H5a2 2 0 01-2-2zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  photos: 'M7 4h12a2 2 0 012 2v10a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2zM5 14l4-4 5 5 2.5-2.5L21 17M2 8v11a2 2 0 002 2h13',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5', excel: 'M4 4h16v16H4zM4 10h16M10 10v10M4 15h16', download: 'M12 4v11M7 10.5l5 5 5-5M4 20h16', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  edit: 'M4 20l1-4.5L16.5 4 20 7.5 8.5 19z', zoom: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20.5 20.5M10.5 8v5M8 10.5h5', turn: 'M19 12a7 7 0 11-2.2-5.1M19 3v4.5h-4.5',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-4', share: 'M12 15V4M8 7.5L12 4l4 3.5M5 12v8h14v-8', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', person: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c.8-4 3.700-6 7.500-6s6.700 2 7.500 6',
  people: 'M9 12a3.700 3.700 0 100-7.400 3.700 3.700 0 000 7.400zM2.500 20c.6-3.700 3-5.500 6.500-5.500s5.900 1.800 6.500 5.500M16 5a3.500 3.500 0 010 6.800M18 14.800c2 .7 3.200 2.500 3.600 5.200',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.500 2', alert: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7.500v5.500M12 16.500v.1', eye: 'M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12zM12 14.800a2.800 2.800 0 100-5.600 2.800 2.800 0 000 5.600z',
  keyboard: 'M3 6h18v12H3zM7 10h.1M11 10h.1M15 10h.1M18 10h-.1M8 14h8', sun: 'M12 16.500a4.500 4.500 0 100-9 4.500 4.500 0 000 9zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.300 1.300M17.700 17.700L19 19M5 19l1.300-1.300M17.700 6.300L19 5',
  moon: 'M20 14.500A8.500 8.500 0 119.500 4a7 7 0 0010.500 10.500z', globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
};
export const iconNames = Object.keys(I);
const FLIP = ['back', 'forward', 'undo'];
export interface IconProps { name: string; size?: 20 | 24 | number; label?: string }
export function Icon({ name, size = 24, label }: IconProps) {
  return (
    <svg className={`ak-icon ${FLIP.includes(name) ? 'ak-flip' : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.300" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={I[name]} />
    </svg>
  );
}

// ---------------------------------------------------------------- Logo
/** ≃ : a wave over a straight line */
const MARK = 'M12 25C19 10 25 12 32 21S45 32 52 17M12 45H52';
export interface LogoProps { kind?: 'word' | 'mark' | 'stretch'; script?: Lang; height?: number }
/** The name, written in the script of the page. `stretch` fills the width and can be pulled. */
export function Logo({ kind = 'word', script, height }: LogoProps) {
  const lang = useLang(), s = script ?? lang, W = WORDS[s], name = s === 'ar' ? 'أكيد' : 'Akeed';
  if (kind === 'mark') {
    const h = height ?? 44;
    return <svg className="ak-logo" width={h} height={h} viewBox="0 0 64 64" role="img" aria-label={name}><rect width="64" height="64" rx="16" fill="var(--field)" /><path d={MARK} fill="none" stroke="var(--on-field)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (kind === 'stretch') return <StretchedName W={W} name={name} ar={s === 'ar'} />;
  const h = height ?? 34, vh = W.y[1] - W.y[0];
  return <svg className="ak-logo" height={h} width={Math.round((W.w / vh) * h)} viewBox={`0 ${-W.y[1]} ${W.w} ${vh}`} role="img" aria-label={name}><path fill="currentColor" d={wordPath(W, {})} /></svg>;
}
function StretchedName({ W, name, ar }: { W: any; name: string; ar: boolean }) {
  const svg = useRef<SVGSVGElement>(null), path = useRef<SVGPathElement>(null), width = useWidth(svg), m = useMotion();
  const vh = W.y[1] - W.y[0], n = W.cuts.length;
  const h = Math.max(ar ? 104 : 66, Math.min(width * (ar ? 0.215 : 0.158), 300)), k = h / vh; // the same as in the CSS
  const max = width ? Math.max(0, (width / k - W.w) / n) : 0;
  useEffect(() => {
    if (!m || !width) return;
    const v = { d: max, amp: 0, phase: 0, waves: 0.5 }, el = svg.current!;
    const draw = () => { path.current?.setAttribute('d', wordPath(W, v)); if (ar) path.current?.setAttribute('transform', `translate(${(max - v.d) * n} 0)`); };
    let start: number | null = null;
    const down = (e: PointerEvent) => { start = e.clientX; el.setPointerCapture(e.pointerId); m.gsap.killTweensOf(v); };
    const move = (e: PointerEvent) => {
      if (start === null) return;
      const r = el.getBoundingClientRect(), dx = (e.clientX - start) * (ar ? 1 : -1);
      v.amp = Math.max(-150, Math.min(150, -((e.clientY - r.top) / r.height - 0.5) * 420));
      v.d = Math.max(0, max - Math.max(0, dx) * 2); draw();
    };
    const up = () => { if (start === null) return; start = null; m.gsap.to(v, { d: max, amp: 0, duration: 1.4, ease: 'elastic.out(1.1,.25)', onUpdate: draw }); };
    const stop = new AbortController(), o = { signal: stop.signal };
    el.addEventListener('pointerdown', down, o); el.addEventListener('pointermove', move, o); el.addEventListener('pointerup', up, o); el.addEventListener('pointercancel', up, o);
    return () => { stop.abort(); m.gsap.killTweensOf(v); };
  }, [m, width, max, W, ar, n]);
  return <svg ref={svg} className={`ak-logo ak-logo--stretch ${ar ? 'is-ar' : ''}`} viewBox={`0 ${-W.y[1] - vh * 0.06} ${width ? width / k : W.w} ${vh * 1.12}`} preserveAspectRatio={ar ? 'xMaxYMid' : 'xMinYMid'} role="img" aria-label={name}><path ref={path} fill="currentColor" d={wordPath(W, { d: max })} /></svg>;
}

// ---------------------------------------------------------------- Button
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { kind?: 'primary' | 'secondary' | 'quiet' | 'danger'; size?: 'touch' | 'control'; icon?: string; busy?: boolean; href?: string; wide?: boolean }
export function Button({ kind = 'secondary', size = 'touch', icon, busy, href, wide, children, className = '', disabled, ...rest }: ButtonProps) {
  const cls = `ak-btn ak-btn--${kind} ak-btn--${size} ${wide ? 'ak-btn--wide' : ''} label ${className}`;
  const inner = <><span className="ak-btn-in">{icon && <Icon name={icon} size={size === 'touch' ? 24 : 20} />}{children}</span>{busy && <Line state="reading" height={10} weight={3} className="ak-btn-busy" />}</>;
  if (href) return <a className={cls} href={href}>{inner}</a>;
  return <button type="button" className={cls} disabled={disabled} aria-busy={busy || undefined} {...rest} onClick={busy ? undefined : rest.onClick}>{inner}</button>;
}

// ---------------------------------------------------------------- Field
export interface FieldProps { label: string; type?: 'text' | 'email' | 'password' | 'amount' | 'date'; value?: string; onChange?: (v: string) => void; hint?: string; error?: string; doubt?: string; disabled?: boolean; size?: 'touch' | 'control'; autoComplete?: string; name?: string }
export function Field({ label, type = 'text', value, onChange, hint, error, doubt, disabled, size = 'touch', autoComplete, name }: FieldProps) {
  const id = useId(), say = useSay(), [own, setOwn] = useState(value ?? ''), [see, setSee] = useState(false);
  useEffect(() => { if (value !== undefined) setOwn(value); }, [value]);
  const note = error ?? doubt ?? hint;
  const put = (v: string) => { const x = type === 'amount' ? clean(v) : v; setOwn(x); onChange?.(x); };
  return (
    <div className={`ak-field ak-field--${size} ${error ? 'is-error' : doubt ? 'is-doubt' : ''}`}>
      <label className="label" htmlFor={id}>{label}</label>
      <span className="ak-field-box">
        <input id={id} name={name} className={type === 'amount' ? 'number' : 'body'} type={type === 'amount' || type === 'date' ? 'text' : type === 'password' && see ? 'text' : type} inputMode={type === 'amount' ? 'decimal' : type === 'date' ? 'numeric' : undefined}
          dir={type === 'text' ? 'auto' : 'ltr'} value={own} disabled={disabled} autoComplete={autoComplete} aria-invalid={error ? true : undefined} aria-describedby={note ? id + 'n' : undefined} onChange={(e) => put(e.target.value)} />
        {type === 'password' && <button type="button" className="ak-field-eye" aria-pressed={see} aria-label={say('Show password', 'إظهار كلمة المرور')} onClick={() => setSee(!see)}><Icon name="eye" size={20} /></button>}
      </span>
      {doubt && !error && <Line state="doubt" height={10} weight={3} className="ak-field-wave" />}
      {note && <span id={id + 'n'} className="ak-field-note small">{error && <Icon name="alert" size={20} />}{note}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- Choice
export interface ChoiceOption { value: string; label: React.ReactNode; note?: React.ReactNode; count?: number }
export interface ChoiceProps { kind?: 'halves' | 'answers' | 'tabs' | 'switch'; label: string; options: ChoiceOption[]; value?: string; suggested?: string; onChange?: (v: string) => void }
export function Choice({ kind = 'switch', label, options, value, suggested, onChange }: ChoiceProps) {
  const id = useId(), box = useRef<HTMLDivElement>(null);
  const keys = (e: React.KeyboardEvent) => {
    const rtl = getComputedStyle(box.current!).direction === 'rtl';
    const step = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? 1 : e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll('input')], i = all.indexOf(document.activeElement as HTMLInputElement);
    const next = all[(i + step + all.length) % all.length];
    next.focus(); onChange?.(next.value);
  };
  return (
    <div ref={box} className={`ak-choice ak-choice--${kind}`} role="radiogroup" aria-label={label} onKeyDown={keys}>
      {options.map((o) => (
        <label key={o.value} className={`ak-choice-one ${value === o.value ? 'is-on' : ''} ${suggested === o.value && !value ? 'is-suggested' : ''}`}>
          <input type="radio" name={id} value={o.value} checked={value === o.value} onChange={() => onChange?.(o.value)} />
          <span className={kind === 'answers' ? 'number-xl' : kind === 'halves' ? 'heading' : 'label'}>{o.label}{o.count !== undefined && <span className="ak-choice-count"> {o.count}</span>}</span>
          {o.note && <span className={kind === 'answers' ? 'ak-answer-ar' : 'body'}>{o.note}</span>}
        </label>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Money
export interface MoneyProps { value?: string | null; currency?: string; size?: 'xl' | 'l' | 'normal'; bare?: boolean }
/** An amount from the API's text. Never turns around in Arabic. */
export function Money({ value, currency = 'USD', size = 'normal', bare }: MoneyProps) {
  const lang = useLang(), cls = `ak-money ${size === 'xl' ? 'number-xl' : size === 'l' ? 'number-l' : 'number'}`;
  if (value === null || value === undefined || value === '') return <span className={cls}>–</span>;
  const neg = value.startsWith('-'), v = neg ? value.slice(1) : value, n = formatNumber(v, currency === 'LBP' ? 0 : 2), sign = neg ? '-' : '';
  if (bare) return <bdi dir="ltr" className={cls}>{sign + n}</bdi>;
  if (currency === 'USD') return <bdi dir="ltr" className={cls}>{sign}${n}</bdi>;
  const unit = currency === 'LBP' ? (lang === 'ar' ? 'ل.ل.' : 'LBP') : currency;
  return lang === 'ar'
    ? <bdi dir="rtl" className={cls}><bdi dir="ltr">{sign + n}</bdi> <span className="ak-money-unit">{unit}</span></bdi>
    : <bdi dir="ltr" className={cls}><span className="ak-money-unit">{unit}</span> {sign + n}</bdi>;
}

// ---------------------------------------------------------------- DoubtMark
export interface DoubtMarkProps { reason: string; kind?: 'cell' | 'row' | 'block'; children?: React.ReactNode }
/** Shape, question mark and words together. The only orange thing in Akeed. */
export function DoubtMark({ reason, kind = 'cell', children }: DoubtMarkProps) {
  const say = useSay(), q = <span className="ak-q" aria-hidden="true">{say('?', '؟')}</span>;
  if (kind === 'cell') return <span className="ak-doubt ak-doubt--cell" title={reason}><span className="ak-doubt-v">{children}<Line state="doubt" height={9} weight={3} /></span>{q}<span className="ak-sr">{reason}</span></span>;
  return <div className={`ak-doubt ak-doubt--${kind}`}>{q}<div className="ak-doubt-t"><p className={kind === 'block' ? 'heading' : 'label'}>{reason}</p>{children}</div>{kind === 'block' && <Line state="doubt" height={26} weight={5} />}</div>;
}

// ---------------------------------------------------------------- StatusChip
export type Status = 'reading' | 'needs_check' | 'ready' | 'approved' | 'failed';
const STATUS: Record<Status, [LineState, string, string]> = {
  reading: ['reading', 'Reading', 'قيد القراءة'], needs_check: ['doubt', 'To check', 'للمراجعة'], ready: ['ready', 'Ready to approve', 'جاهزة للتسجيل'],
  approved: ['sure', 'Approved', 'مسجّلة'], failed: ['broken', 'Not read', 'لم تُقرأ'],
};
export interface StatusChipProps { status: Status; compact?: boolean }
export function StatusChip({ status, compact }: StatusChipProps) {
  const say = useSay(), [line, en, ar] = STATUS[status];
  return <span className={`ak-status ak-status--${status} label`}><Line state={line} length={compact ? 28 : 44} height={16} weight={4} />{say(en, ar)}</span>;
}

// ---------------------------------------------------------------- Notice
export interface NoticeProps { kind?: 'inline' | 'bar' | 'toast'; tone?: 'info' | 'good' | 'problem'; title: string; children?: React.ReactNode; action?: { label: string; onClick?: () => void }; onClose?: () => void }
export function Notice({ kind = 'inline', tone = 'info', title, children, action, onClose }: NoticeProps) {
  const say = useSay();
  return (
    <div className={`ak-notice ak-notice--${kind} ak-notice--${tone}`} role={tone === 'problem' ? 'alert' : 'status'}>
      {tone === 'good' ? <Line state="sure" length={36} height={18} weight={4} /> : tone === 'problem' ? <Icon name="alert" /> : null}
      <div className="ak-notice-t">
        <div className="ak-notice-w"><p className="label">{title}</p>{children && <div className="small">{children}</div>}</div>
        {action && <button type="button" className="ak-notice-a label" onClick={action.onClick}>{action.label}</button>}
      </div>
      {onClose && <button type="button" className="ak-notice-x" aria-label={say('Close', 'إغلاق')} onClick={onClose}><Icon name="close" size={20} /></button>}
    </div>
  );
}

// ---------------------------------------------------------------- Dialog
export interface DialogProps { title: string; open: boolean; onClose: () => void; children?: React.ReactNode; actions?: React.ReactNode; modal?: boolean }
export function Dialog({ title, open, onClose, children, actions, modal = true }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), say = useSay();
  useEffect(() => {
    const d = ref.current!;
    if (!modal) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, modal]);
  return (
    <dialog ref={ref} open={modal ? undefined : open} className={`ak-dialog ${modal ? '' : 'ak-dialog--here'}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (modal && e.target === ref.current) onClose(); }}>
      <div className="ak-dialog-in">
        <div className="ak-dialog-h"><h2 id={id} className="heading">{title}</h2><button type="button" className="ak-iconbtn" aria-label={say('Close', 'إغلاق')} onClick={onClose}><Icon name="close" /></button></div>
        {children && <div>{children}</div>}
        {actions && <div className="ak-row">{actions}</div>}
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------- EmptyState
export interface EmptyStateProps { kind?: 'empty' | 'problem' | 'missing'; title: string; children?: React.ReactNode; action?: React.ReactNode }
export function EmptyState({ kind = 'empty', title, children, action }: EmptyStateProps) {
  return (
    <div className={`ak-empty ak-empty--${kind}`}>
      <Line state={kind === 'empty' ? 'ready' : kind === 'problem' ? 'broken' : 'doubt'} height={34} weight={6} />
      <h2 className="title">{title}</h2>
      {children && <div className="body">{children}</div>}
      {action}
    </div>
  );
}
export { arabicDigits };
