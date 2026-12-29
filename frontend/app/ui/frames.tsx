import type * as React from 'react';
import { useSay, useLang, plural } from './core';
import { Button, Icon, Line, Logo, Money, StatusChip, type Status } from './base';

// ---------------------------------------------------------------- AppFrame
export interface AppFrameProps { kind?: 'shop' | 'desk'; className?: string; title: string; back?: () => void; actions?: React.ReactNode; bar?: React.ReactNode; offline?: boolean; children?: React.ReactNode }
export function AppFrame({ kind = 'shop', className = '', title, back, actions, bar, offline, children }: AppFrameProps) {
  const say = useSay();
  return (
    <div className={`ak-app ak-app--${kind} ${className}`}>
      <header className="ak-app-head">
        {back ? <button type="button" className="ak-iconbtn" aria-label={say('Back', 'رجوع')} onClick={back}><Icon name="back" /></button> : kind === 'desk' ? <Logo kind="mark" height={40} /> : null}
        <span className="label ak-app-title"><bdi>{title}</bdi></span>
        {actions}
      </header>
      {offline && <div className="ak-app-off small"><Line state="broken" length={36} height={14} weight={3} />{say('No internet. What you see may be old.', 'لا يوجد إنترنت. قد يكون ما تراه قديماً.')}</div>}
      <main className="ak-app-main">{children}</main>
      {bar && <div className="ak-app-bar">{bar}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- MonthPicker
export const monthName = (month: string, lang: 'ar' | 'en', year = true) =>
  new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', { month: 'long', ...(year ? { year: 'numeric' as const } : {}) }).format(new Date(month + '-15T12:00:00Z'));
export interface MonthPickerProps { month: string; months?: string[]; onChange?: (m: string) => void }
export function MonthPicker({ month, months, onChange }: MonthPickerProps) {
  const lang = useLang(), say = useSay();
  const list = months ?? Array.from({ length: 12 }, (_, i) => { const d = new Date(month + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
  return (
    <label className="ak-month heading">
      <span className="ak-sr">{say('Month', 'الشهر')}</span>
      <span aria-hidden="true">{monthName(month, lang)}</span><Icon name="down" size={20} />
      <select className="body" value={month} onChange={(e) => onChange?.(e.target.value)}>{list.map((m) => <option key={m} value={m}>{monthName(m, lang)}</option>)}</select>
    </label>
  );
}

// ---------------------------------------------------------------- InvoiceDots
export interface InvoiceDotsProps { kind?: 'clients' | 'test'; groups: { kind: 'approved' | 'open' | 'right' | 'marked' | 'missed' | 'none'; count: number }[]; label: string }
/** One square for each invoice. More than 80 becomes one bar. */
export function InvoiceDots({ kind = 'clients', groups, label }: InvoiceDotsProps) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  if (kind === 'clients' && total > 80) return <span className="ak-bar" role="img" aria-label={label}>{groups.filter((g) => g.count).map((g) => <i key={g.kind} className={`ak-dot--${g.kind}`} style={{ flexGrow: g.count }} />)}</span>;
  return <span className={`ak-dots ak-dots--${kind}`} role="img" aria-label={label}>{groups.flatMap((g) => Array.from({ length: g.count }, (_, i) => <i key={g.kind + i} className={`ak-dot--${g.kind}`} />))}</span>;
}

// ---------------------------------------------------------------- RecordList
export interface InvoiceRow { id: string; supplier?: string | null; number?: string | null; date?: string; total?: string | null; currency?: string; status: Status; photo?: string }
export interface ClientRow { id: string; name: string; approved: number; total: number; /** open because a number is in doubt */ check?: number }
export interface PersonRow { id: string; name: string; email: string }
export interface RecordListProps { kind: 'strip' | 'days' | 'table' | 'queue' | 'clients' | 'people'; rows: any[]; label: string; chosen?: string; loading?: boolean; onOpen?: (id: string) => void; /** a look at it: the mouse or the keyboard is on it */ onNear?: (id: string) => void; onRemove?: (id: string) => void }
export function RecordList({ kind, rows, label, chosen, loading, onOpen, onNear, onRemove }: RecordListProps) {
  const say = useSay(), lang = useLang();
  if (loading) return <div className={`ak-list ak-list--loading`} aria-busy="true" aria-label={label}>{[72, 54, 63].map((w) => <div key={w} className="ak-list-row"><Line state="ready" height={14} weight={8} length={w * 3} /></div>)}</div>;
  const who = (r: InvoiceRow) => <bdi>{r.supplier ?? say('Supplier not read', 'لم يُقرأ اسم المورّد')}</bdi>;
  if (kind === 'strip' || kind === 'queue')
    return (
      <ul className={`ak-${kind}`} aria-label={label}>
        {(rows as InvoiceRow[]).map((r) => (
          <li key={r.id}><button type="button" className={chosen === r.id ? 'is-on' : ''} aria-current={chosen === r.id || undefined} onClick={() => onOpen?.(r.id)}>
            {kind === 'strip' && <span className="ak-thumb ak-stage">{r.photo ? <img src={r.photo} alt="" /> : <bdi className="label">{r.supplier}</bdi>}</span>}
            <span className="ak-strip-t">{kind === 'queue' && <><span className="small">{who(r)}</span><Money value={r.total} currency={r.currency} /></>}<StatusChip status={r.status} compact={kind === 'queue'} /></span>
          </button></li>
        ))}
      </ul>
    );
  if (kind === 'clients')
    return (
      <ul className="ak-list" aria-label={label}>
        {(rows as ClientRow[]).map((c) => {
          const open = c.total - c.approved, check = c.check ?? 0;
          return (
            <li key={c.id}><button type="button" className={`ak-client ${open ? '' : 'is-done'}`} onClick={() => onOpen?.(c.id)}>
              <bdi className="heading">{c.name}</bdi>
              <span className="body ak-client-n">{open > check ? plural(lang, open, { en: ['# open', '# open'], ar: { one: 'واحدة مفتوحة', two: 'اثنتان مفتوحتان', other: '# مفتوحة' } }) : !open && (c.total ? say('complete', 'مكتمل') : say('nothing received', 'لم يصل شيء'))}{open > check && check > 0 && say(', ', '، ')}{check > 0 && say(`${check} to check`, `${check} للمراجعة`)}</span>
              {open > 0 && <InvoiceDots groups={[{ kind: 'approved', count: c.approved }, { kind: 'marked', count: check }, { kind: 'open', count: open - check }]} label={say(`${c.approved} of ${c.total} approved`, `${c.approved} من ${c.total} مسجّلة`)} />}
              <Icon name="forward" size={20} />
            </button></li>
          );
        })}
      </ul>
    );
  if (kind === 'people')
    return <ul className="ak-list" aria-label={label}>{(rows as PersonRow[]).map((p) => <li key={p.id} className="ak-list-row ak-person"><span><bdi className="heading">{p.name}</bdi><br /><bdi dir="ltr" className="small ak-soft">{p.email}</bdi></span>{onRemove && <Button kind="quiet" onClick={() => onRemove(p.id)}>{say('Remove', 'إزالة')}</Button>}</li>)}</ul>;
  if (kind === 'days') {
    const days = [...new Set((rows as InvoiceRow[]).map((r) => r.date))];
    return <div className="ak-days" aria-label={label}>{days.map((d) => <section key={d}><h3 className="small ak-soft">{d}</h3><ul className="ak-list">{(rows as InvoiceRow[]).filter((r) => r.date === d).map((r) => <li key={r.id}><button type="button" className="ak-day" onClick={() => onOpen?.(r.id)}><span className="body">{who(r)}</span><Money value={r.total} currency={r.currency} /></button></li>)}</ul></section>)}</div>;
  }
  return (
    <div className="ak-scroll"><table role="table" className="ak-table" aria-label={label}>
      <thead role="rowgroup" className="small ak-soft"><tr role="row"><th role="columnheader">{say('Date', 'التاريخ')}</th><th role="columnheader">{say('Supplier', 'المورّد')}</th><th role="columnheader" className="ak-hide-narrow">{say('Invoice', 'الفاتورة')}</th><th role="columnheader" className="ak-end">{say('Total', 'المجموع')}</th><th role="columnheader">{say('Status', 'الحالة')}</th></tr></thead>
      <tbody role="rowgroup">{(rows as InvoiceRow[]).map((r) => (
        <tr key={r.id} role="row" className={chosen === r.id ? 'is-on' : ''} onClick={() => onOpen?.(r.id)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') onNear?.(r.id); }} onFocus={() => onNear?.(r.id)}>
          <td role="cell" className="small"><bdi dir="ltr">{r.date ?? '–'}</bdi></td><td role="cell" className="body"><button type="button" className="ak-plain" aria-current={chosen === r.id || undefined}>{who(r)}</button></td><td role="cell" className="small ak-hide-narrow"><bdi dir="ltr">{r.number ?? '–'}</bdi></td>
          <td role="cell" className="ak-end"><Money value={r.total} currency={r.currency} /></td><td role="cell"><StatusChip status={r.status} compact /></td>
        </tr>))}</tbody>
    </table></div>
  );
}
