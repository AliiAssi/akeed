import type * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useSay, useLang, plural, times, plus, same, isNumber, formatNumber, clean, arabicDigits } from './core';
import { Button, Choice, DoubtMark, Field, Icon, Line, Money, StatusChip } from './base';
import { monthName } from './frames';

// ---------------------------------------------------------------- PhotoInput
export interface PhotoInputProps { kind?: 'bar' | 'buttons' | 'drop'; multiple?: boolean; onPhotos: (files: File[]) => void; children?: React.ReactNode }
export function PhotoInput({ kind = 'bar', multiple = true, onPhotos, children }: PhotoInputProps) {
  const say = useSay(), cam = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null), [over, setOver] = useState(false);
  const take = (l: FileList | null) => { if (l?.length) onPhotos([...l]); };
  const inputs = <>
    <input ref={cam} hidden type="file" accept="image/*" capture="environment" onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
    <input ref={pick} hidden type="file" accept="image/jpeg,image/png,application/pdf" multiple={multiple} onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
  </>;
  if (kind === 'drop')
    return (
      <div className={`ak-drop ${over ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
        {inputs}<Line state={over ? 'sure' : 'ready'} height={24} />
        <p className="heading">{over ? say('Let go to add', 'أفلت للإضافة') : say('Drop photos or PDFs anywhere on this page', 'أفلت الصور أو ملفات PDF في أي مكان من هذه الصفحة')}</p>
        <Button size="control" icon="file" onClick={() => pick.current?.click()}>{say('Choose files', 'اختيار ملفات')}</Button>{children}
      </div>
    );
  const take1 = <Button kind="primary" icon="camera" wide={kind === 'bar'} onClick={() => cam.current?.click()}>{say('Photograph', 'تصوير')}</Button>;
  return <div className={`ak-photoin ak-photoin--${kind}`}>{inputs}{kind === 'bar' ? <><button type="button" className="ak-iconbtn" aria-label={say('Gallery', 'المعرض')} onClick={() => pick.current?.click()}><Icon name="photos" /></button>{take1}</> : <>{take1}<Button icon="photos" onClick={() => pick.current?.click()}>{say('Gallery', 'المعرض')}</Button></>}</div>;
}

// ---------------------------------------------------------------- UploadList
export interface UploadItem { id: string; photo?: string; state: 'waiting' | 'preparing' | 'sending' | 'reading' | 'done' | 'problem'; percent?: number; problem?: string }
export interface UploadListProps { items: UploadItem[]; onRetry?: (id: string) => void; onRemove?: (id: string) => void }
export function UploadList({ items, onRetry, onRemove }: UploadListProps) {
  const say = useSay();
  const text = (i: UploadItem) => ({ waiting: say('Waiting', 'بالانتظار'), preparing: say('Preparing', 'تحضير'), sending: say(`Sending ${i.percent ?? 0}%`, `إرسال ${i.percent ?? 0}%`), reading: say('Reading', 'قيد القراءة'), done: say('Done', 'تم'), problem: i.problem ?? say('Not sent', 'لم تُرسل') })[i.state];
  return (
    <ul className="ak-uploads">
      {items.map((i, n) => (
        <li key={i.id} className={`ak-upload is-${i.state}`}>
          <span className="ak-thumb ak-stage">{i.photo && <img src={i.photo} alt={say(`Photo ${n + 1}`, `الصورة ${n + 1}`)} />}{(i.state === 'waiting' || i.state === 'sending' || i.state === 'problem') && onRemove && <button type="button" className="ak-upload-x" aria-label={say(`Remove photo ${n + 1}`, `إزالة الصورة ${n + 1}`)} onClick={() => onRemove(i.id)}><Icon name="close" size={20} /></button>}</span>
          {i.state === 'sending' ? <span className="ak-send" role="progressbar" aria-valuenow={i.percent ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={text(i)}><i style={{ inlineSize: `${i.percent ?? 0}%` }} /></span>
            : <Line state={i.state === 'done' ? 'sure' : i.state === 'reading' ? 'reading' : i.state === 'problem' ? 'broken' : 'ready'} height={14} weight={4} />}
          <span className="small">{text(i)}</span>
          {i.state === 'problem' && onRetry && <button type="button" className="ak-link small" onClick={() => onRetry(i.id)}>{say('Try again', 'إعادة المحاولة')}</button>}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- PhotoView
export interface PhotoViewProps { src?: string; alt: string; kind?: 'top' | 'strip' | 'stage' | 'small'; state?: 'shown' | 'loading' | 'deleted' | 'problem'; children?: React.ReactNode }
export function PhotoView({ src, alt, kind = 'top', state = 'shown', children }: PhotoViewProps) {
  const say = useSay(), [zoom, setZoom] = useState(1), [turn, setTurn] = useState(0), [at, setAt] = useState({ x: 0, y: 0 }), from = useRef<{ x: number; y: number } | null>(null);
  const z = (n: number) => { const v = Math.min(4, Math.max(1, zoom * n)); setZoom(v); if (v === 1) setAt({ x: 0, y: 0 }); };
  return (
    <figure className={`ak-photo ak-stage ak-photo--${kind}`}>
      {state === 'shown' && src ? (
        <div className="ak-photo-box" style={{ touchAction: zoom > 1 ? 'none' : 'pan-y', cursor: zoom > 1 ? 'grab' : undefined }}
          onPointerDown={(e) => { if (zoom > 1 && !(e.target as Element).closest('button')) { from.current = { x: e.clientX - at.x, y: e.clientY - at.y }; e.currentTarget.setPointerCapture(e.pointerId); } }}
          onPointerMove={(e) => { if (from.current) setAt({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }); }} onPointerUp={() => (from.current = null)} onPointerCancel={() => (from.current = null)}
          onDoubleClick={() => z(zoom > 1 ? 0 : 2.2)}>
          <img src={src} alt={alt} draggable={false} style={{ transform: `translate(${at.x}px,${at.y}px) scale(${zoom * (turn % 180 ? 0.74 : 1)}) rotate(${turn}deg)` }} />
          {children}
        </div>
      ) : (
        <div className="ak-photo-none"><Line state={state === 'loading' ? 'reading' : 'broken'} length={96} height={22} /><p className="label">{state === 'loading' ? say('Loading the photo', 'تحميل الصورة') : state === 'deleted' ? say('The photo was deleted. The numbers are still here.', 'حُذفت الصورة. الأرقام ما زالت هنا.') : say('The photo did not load.', 'لم تُحمّل الصورة.')}</p></div>
      )}
      {kind !== 'small' && state === 'shown' && (
        <figcaption className="ak-photo-tools" dir="ltr">
          <button type="button" className="ak-iconbtn" aria-label={say('Smaller', 'تصغير')} aria-disabled={zoom === 1} onClick={() => z(1 / 1.5)}><Icon name="minus" /></button>
          <button type="button" className="ak-iconbtn" aria-label={say('Larger', 'تكبير')} onClick={() => z(1.5)}><Icon name="plus" /></button>
          <button type="button" className="ak-iconbtn" aria-label={say('Turn', 'تدوير')} onClick={() => setTurn(turn + 90)}><Icon name="turn" /></button>
        </figcaption>
      )}
    </figure>
  );
}

// ---------------------------------------------------------------- ReadingProgress
export interface ReadingProgressProps { since: number; done?: boolean; children?: React.ReactNode }
/** Honest waiting: a moving line, the real seconds, no invented percentage. */
export function ReadingProgress({ since, done, children }: ReadingProgressProps) {
  const say = useSay(), [now, set] = useState(() => Date.now());
  useEffect(() => { if (done) return; const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t); }, [done]);
  const s = Math.max(0, Math.round((now - since) / 1000));
  return (
    <div className="ak-reading">
      <Line state={done ? 'sure' : 'reading'} height={36} weight={6} />
      <div className="ak-reading-t"><p className="heading" role="status">{done ? say('The invoice is ready', 'أصبحت الفاتورة جاهزة') : say('Akeed reads it twice', 'أكيد يقرأها مرتين')}</p>{!done && <bdi dir={say('ltr', 'rtl')} className="number ak-soft" aria-hidden="true">{say(`${s} s`, `${s} ث`)}</bdi>}</div>
      {!done && <p className="body ak-soft">{s >= 60 ? say('It is taking longer than usual.', 'الأمر يستغرق وقتاً أطول من المعتاد.') : say('You can leave this page. We go on reading.', 'يمكنك مغادرة الصفحة. نتابع القراءة وحدنا.')}</p>}
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- QuestionCard
export interface QuestionCardProps {
  question: string; values: string[]; onAnswer?: (value: string) => void; onLater?: () => void; saving?: boolean;
  /** The row on the paper. `asks` is the part in doubt. Leave out for questions without a sum. */
  row?: { quantity?: string; price?: string; total?: string; asks: 'quantity' | 'price' | 'total' };
}
export function QuestionCard({ question, values, row, onAnswer, onLater, saving }: QuestionCardProps) {
  const say = useSay(), [pick, setPick] = useState<string>(), [hover, setHover] = useState<string>(), [typing, setTyping] = useState(false), [own, setOwn] = useState('');
  const sum = (v?: string) => {
    if (!row || !isNumber(v)) return null;
    const q = row.asks === 'quantity' ? v : row.quantity, p = row.asks === 'price' ? v : row.price, t = row.asks === 'total' ? v : row.total;
    if (!isNumber(q) || !isNumber(p) || !isNumber(t)) return null;
    return { q, p, t, makes: times(q, p), fits: same(times(q, p), t) };
  };
  const fit = values.filter((v) => sum(v)?.fits), suggested = fit.length === 1 ? fit[0] : undefined;
  const shown = pick ?? hover ?? (typing ? clean(own) : undefined), now = sum(shown), number = values.every(isNumber);
  const slot = (part: string, v?: string) => (row?.asks === part ? (shown && isNumber(shown) ? <b>{part === 'quantity' ? shown : formatNumber(shown)}</b> : <span className="ak-q" aria-label={say('not clear', 'غير واضح')}>{say('?', '؟')}</span>) : <span>{v ? (part === 'quantity' ? v : formatNumber(v)) : '–'}</span>);
  const choose = (v: string) => { setPick(v); onAnswer?.(v); };
  return (
    <section className="ak-ask">
      <Line state={now?.fits || (pick && !row) ? 'sure' : 'doubt'} height={44} weight={6} className="ak-ask-line" />
      <h2 className="heading">{question}</h2>
      {row && <p className="ak-sum number-l" dir="ltr">{slot('quantity', row.quantity)}<i>×</i>{slot('price', row.price)}<i>=</i>{slot('total', row.total)}</p>}
      {row && <p className="body ak-ask-why" role="status">{now ? (now.fits ? say('fits the paper', 'مطابق للورقة') : <>{say('makes ', 'يساوي ')}<bdi dir="ltr">{formatNumber(now.makes)}</bdi>{say(', the paper says ', '، والمكتوب ')}<bdi dir="ltr">{formatNumber(now.t)}</bdi></>) : suggested ? <><bdi dir="ltr">{suggested}</bdi>{say(' fits the total of the line', ' يطابق مجموع السطر')}</> : say('The number is not clear on the photo.', 'الرقم غير واضح في الصورة.')}</p>}
      {typing ? (
        <form className="ak-ask-own" onSubmit={(e) => { e.preventDefault(); if (own) choose(number ? clean(own) : own); }}>
          <Field label={number ? say('Type the number', 'اكتب الرقم') : say('Type it', 'اكتبه')} type={number ? 'amount' : 'text'} value={own} onChange={(v) => { setOwn(v); setPick(undefined); }} />
          <div className="ak-row"><Button kind="primary" busy={saving} onClick={() => own && choose(number ? clean(own) : own)}>{say('Save', 'حفظ')}</Button><Button kind="quiet" onClick={() => { setTyping(false); setPick(undefined); }}>{say('Back to the choices', 'العودة إلى الخيارات')}</Button></div>
        </form>
      ) : (
        <>
          <div onPointerOver={(e) => { const v = (e.target as Element).closest('label')?.querySelector('input')?.value; if (v && e.pointerType === 'mouse') setHover(v); }} onPointerLeave={() => setHover(undefined)}>
            <Choice kind={number ? 'answers' : 'halves'} label={question} value={pick} suggested={suggested} onChange={choose} options={values.map((v) => ({ value: v, label: number ? <bdi dir="ltr">{v}</bdi> : <bdi>{v}</bdi>, note: number ? <bdi dir="ltr">{arabicDigits(v)}</bdi> : undefined }))} />
          </div>
          <div className="ak-row ak-between"><Button kind="quiet" onClick={() => { setTyping(true); setPick(undefined); }}>{number ? say('Another number', 'رقم آخر') : say('Something else', 'شيء آخر')}</Button>{onLater && <Button kind="quiet" onClick={onLater}>{say('Later', 'لاحقاً')}</Button>}</div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- InvoiceSheet
export interface SheetLine { name: string; quantity: string; price: string; total: string; doubt?: string }
export interface Invoice { supplier: string; number: string; date: string; currency: string; total: string; totalLbp?: string; subtotal: string; vat: string; shipping?: string; lines: SheetLine[]; approvedBy?: string }
export interface InvoiceSheetProps { invoice: Invoice; mode?: 'short' | 'full' | 'edit' | 'compare'; other?: Invoice; onChange?: (i: Invoice) => void; children?: React.ReactNode }
export function InvoiceSheet({ invoice: first, mode = 'full', other, onChange, children }: InvoiceSheetProps) {
  const say = useSay(), lang = useLang(), [own, setOwn] = useState(first), [open, setOpen] = useState<number | null>(1);
  useEffect(() => setOwn(first), [first]);
  const v = mode === 'edit' ? own : first, put = (x: Partial<Invoice>) => { const n = { ...own, ...x }; setOwn(n); onChange?.(n); };
  const n = v.lines.length, few = plural(lang, n, { en: ['1 line', '# lines'], ar: { one: 'سطر واحد', two: 'سطران', few: '# أسطر', other: '# سطراً' } });
  const T = { supplier: say('Supplier', 'المورّد'), number: say('Number', 'الرقم'), date: say('Date', 'التاريخ'), subtotal: say('Subtotal', 'المجموع قبل الضريبة'), vat: say('VAT', 'الضريبة'), total: say('Total', 'المجموع') };
  if (mode === 'compare' && other) {
    const rows: [string, React.ReactNode, React.ReactNode, boolean][] = [
      [T.supplier, <bdi>{v.supplier}</bdi>, <bdi>{other.supplier}</bdi>, v.supplier === other.supplier], [T.number, <bdi dir="ltr">{v.number}</bdi>, <bdi dir="ltr">{other.number}</bdi>, v.number === other.number],
      [T.date, <bdi dir="ltr">{v.date}</bdi>, <bdi dir="ltr">{other.date}</bdi>, v.date === other.date], [T.total, <Money value={v.total} currency={v.currency} />, <Money value={other.total} currency={other.currency} />, same(v.total, other.total)]];
    return <table className="ak-table ak-compare"><thead className="small ak-soft"><tr><th /><th>{say('This one', 'هذه')}</th><th>{say('The other', 'الأخرى')}</th></tr></thead><tbody className="body">{rows.map(([l, a, b, eq], i) => <tr key={i}><td className="small ak-soft">{l}</td>{eq ? <td colSpan={2} className="ak-same">{a}<Line state="sure" height={14} weight={3} /></td> : <><td>{a}</td><td>{b}</td></>}</tr>)}</tbody></table>;
  }
  const head = <div className="ak-sheet-h">{mode !== 'edit' && <><Money value={v.total} currency={v.currency} size={mode === 'short' ? 'xl' : 'l'} />{v.totalLbp && <Money value={v.totalLbp} currency="LBP" />}</>}<p className="heading"><bdi>{v.supplier}</bdi></p><p className="body ak-soft"><bdi dir="ltr">{v.date}</bdi>{say(', no. ', '، رقم ')}<bdi dir="ltr">{v.number}</bdi></p></div>;
  if (mode === 'short') return <section className="ak-sheet">{head}<details className="ak-more"><summary className="label"><span>{few}{say(', VAT ', '، الضريبة ')}<Money value={v.vat} currency={v.currency} /></span><Icon name="down" size={20} /></summary><Lines v={v} /></details>{children}</section>;
  if (mode === 'full') return <section className="ak-sheet">{head}<Lines v={v} /><Sums v={v} T={T} />{v.approvedBy && <p className="ak-sheet-ok"><StatusChip status="approved" /><span className="small ak-soft">{v.approvedBy}</span></p>}{children}</section>;
  return (
    <section className="ak-sheet ak-sheet--edit">
      <Field label={T.supplier} value={v.supplier} onChange={(x) => put({ supplier: x })} />
      <div className="ak-two"><Field label={T.number} value={v.number} onChange={(x) => put({ number: x })} /><Field label={T.date} type="date" value={v.date} onChange={(x) => put({ date: x })} /></div>
      <Choice kind="switch" label={say('Currency', 'العملة')} value={v.currency} onChange={(x) => put({ currency: x })} options={[{ value: 'USD', label: say('Dollars', 'دولار') }, { value: 'LBP', label: say('Lira', 'ليرة') }]} />
      <ul className="ak-list">{v.lines.map((l, i) => {
        const set = (x: Partial<SheetLine>) => put({ lines: v.lines.map((y, k) => (k === i ? { ...y, ...x } : y)) });
        const made = isNumber(l.quantity) && isNumber(l.price) ? times(l.quantity, l.price) : null, fits = made && isNumber(l.total) && same(made, l.total);
        return open === i ? (
          <li key={i} className="ak-edit-row"><p className="label"><bdi>{l.name}</bdi></p>
            <div className="ak-edit-sum" dir="ltr"><Field label={say('Quantity', 'العدد')} type="amount" value={l.quantity} onChange={(x) => set({ quantity: x })} /><i>×</i><Field label={say('Price', 'السعر')} type="amount" value={l.price} onChange={(x) => set({ price: x })} /><i>=</i><Field label={T.total} type="amount" value={l.total} onChange={(x) => set({ total: x })} /></div>
            <Line state={fits ? 'sure' : 'doubt'} height={18} weight={4} />
            <p className={`small ${fits ? '' : 'ak-doubt-text'}`} role="status">{fits ? say('fits', 'متطابق') : made ? <>{say('makes ', 'يساوي ')}<bdi dir="ltr">{formatNumber(made)}</bdi></> : say('A number is missing', 'ينقص رقم')}</p></li>
        ) : <li key={i}><button type="button" className="ak-day" onClick={() => setOpen(i)}><span className="body"><bdi>{l.name}</bdi></span><span><bdi dir="ltr" className="small ak-soft">{l.quantity} × {isNumber(l.price) ? formatNumber(l.price) : '–'}</bdi> <Money value={l.total} bare /></span></button></li>;
      })}</ul>
      <Sums v={v} T={T} />{children}
    </section>
  );
}
function Lines({ v }: { v: Invoice }) {
  return <ul className="ak-lines">{v.lines.map((l, i) => <li key={i}><bdi className="body">{l.name}</bdi><span className="ak-lines-n" dir="ltr"><span className="small ak-soft">{l.doubt ? <DoubtMark reason={l.doubt}>{l.quantity}</DoubtMark> : l.quantity} × {formatNumber(l.price)}</span><Money value={l.total} bare /></span></li>)}</ul>;
}
function Sums({ v, T }: { v: Invoice; T: Record<string, string> }) {
  return <dl className="ak-sums"><div className="body ak-soft"><dt>{T.subtotal}</dt><dd><Money value={v.subtotal} bare /></dd></div><div className="body ak-soft"><dt>{T.vat}</dt><dd><Money value={v.vat} bare /></dd></div><div className="label"><dt>{T.total}</dt><dd><Money value={v.total} currency={v.currency} /></dd></div></dl>;
}

// ---------------------------------------------------------------- ExcelPanel
export interface ExcelPanelProps { month: string; approved: number; open: number; totals: { value: string; currency: string }[]; state?: 'ready' | 'making' | 'done' | 'problem'; onDownload?: () => void; onCheck?: () => void; bare?: boolean }
export function ExcelPanel({ month, approved, open, totals, state = 'ready', onDownload, onCheck, bare }: ExcelPanelProps) {
  const say = useSay(), lang = useLang(), name = monthName(month, lang);
  const button = <Button kind="primary" icon="excel" busy={state === 'making'} onClick={onDownload}>{state === 'making' ? say('Making the file', 'تحضير الملف') : say('Download Excel', 'تنزيل Excel')}</Button>;
  if (bare) return button;
  if (!approved) return <section className="ak-excel"><h2 className="heading">{name}</h2><p className="body">{say(`Nothing to download: no approved invoices in ${monthName(month, lang, false)}.`, `لا شيء للتنزيل: لا فواتير مسجّلة في ${monthName(month, lang, false)}.`)}</p></section>;
  return (
    <section className="ak-excel">
      <h2 className="heading">{name}</h2>
      <p className="body ak-soft">{plural(lang, approved, { en: ['# approved invoice', '# approved invoices'], ar: { one: 'فاتورة مسجّلة', two: 'فاتورتان مسجّلتان', few: '# فواتير مسجّلة', other: '# فاتورة مسجّلة' } })}</p>
      <p className="ak-excel-n">{totals.map((t) => <Money key={t.currency} value={t.value} currency={t.currency} size="l" />)}</p>
      {open > 0 && <p className="body">{plural(lang, open, { en: ['# invoice is not approved yet. It is not in the file.', '# invoices are not approved yet. They are not in the file.'], ar: { one: 'فاتورة واحدة لم تُسجَّل بعد، ولن تكون في الملف.', two: 'فاتورتان لم تُسجَّلا بعد، ولن تكونا في الملف.', few: '# فواتير لم تُسجَّل بعد، ولن تكون في الملف.', other: '# فاتورة لم تُسجَّل بعد، ولن تكون في الملف.' } })} <button type="button" className="ak-link body" onClick={onCheck}>{say('Check them', 'مراجعتها')}</button></p>}
      {button}
      {state === 'done' && <p className="ak-excel-ok small" role="status"><Line state="sure" length={36} height={16} weight={4} />{say('The file is in your downloads.', 'الملف في التنزيلات.')}</p>}
      {state === 'problem' && <p className="ak-danger-text small" role="alert">{say('The file could not be made. Try again.', 'لم نتمكّن من تحضير الملف. حاول مرة أخرى.')}</p>}
    </section>
  );
}
export { plus as addAmounts };
