import type * as React from 'react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { InvoiceValues } from '@akeed/shared/invoice';
import { useSay, useLang, useMedia, plural, same, formatNumber, shortDate } from './core';
import { Button, Icon, Line, Money, StatusChip } from './base';
import { monthName } from './frames';

// ---------------------------------------------------------------- PhotoInput
export interface PhotoInputProps { kind?: 'bar' | 'buttons' | 'drop'; /** one was photographed already */ next?: boolean; multiple?: boolean; onPhotos: (files: File[]) => void; children?: React.ReactNode }
export function PhotoInput({ kind = 'bar', next, multiple = true, onPhotos, children }: PhotoInputProps) {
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
  const take1 = <Button kind="primary" icon="camera" wide={kind === 'bar'} onClick={() => cam.current?.click()}>{next ? say('Photograph the next one', 'تصوير الفاتورة التالية') : say('Photograph', 'تصوير')}</Button>;
  return <div className={`ak-photoin ak-photoin--${kind}`}>{inputs}{kind === 'bar' ? <><button type="button" className="ak-iconbtn" aria-label={say('Gallery', 'المعرض')} onClick={() => pick.current?.click()}><Icon name="photos" /></button>{take1}</> : <>{take1}<Button icon="photos" onClick={() => pick.current?.click()}>{say('Gallery', 'المعرض')}</Button></>}</div>;
}

// ---------------------------------------------------------------- UploadList
export interface UploadItem { id: string; photo?: string; state: 'waiting' | 'preparing' | 'sending' | 'reading' | 'done' | 'problem'; percent?: number; problem?: string }
export interface UploadListProps { items: UploadItem[]; onRetry?: (id: string) => void; onRemove?: (id: string) => void; /** for what is done */ onOpen?: (id: string) => void }
export function UploadList({ items, onRetry, onRemove, onOpen }: UploadListProps) {
  const say = useSay();
  const text = (i: UploadItem) => ({ waiting: say('Waiting', 'بالانتظار'), preparing: say('Preparing', 'تحضير'), sending: say(`Sending ${i.percent ?? 0}%`, `إرسال ${i.percent ?? 0}%`), reading: say('Reading', 'قيد القراءة'), done: say('Done', 'تم'), problem: i.problem ?? say('Not sent', 'لم تُرسل') })[i.state];
  return (
    <ul className="ak-uploads">
      {items.map((i, n) => (
        <li key={i.id} className={`ak-upload is-${i.state}`}>
          <span className="ak-thumb ak-stage">{i.photo && <img src={i.photo} alt={say(`Photo ${n + 1}`, `الصورة ${n + 1}`)} />}{(i.state === 'waiting' || i.state === 'problem') && onRemove && <button type="button" className="ak-upload-x" aria-label={say(`Remove photo ${n + 1}`, `إزالة الصورة ${n + 1}`)} onClick={() => onRemove(i.id)}><Icon name="close" size={20} /></button>}</span>
          {i.state === 'sending' ? <span className="ak-send" role="progressbar" aria-valuenow={i.percent ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={text(i)}><i style={{ inlineSize: `${i.percent ?? 0}%` }} /></span>
            : <Line state={i.state === 'done' ? 'sure' : i.state === 'reading' ? 'reading' : i.state === 'problem' ? 'broken' : 'ready'} height={14} weight={4} />}
          <span className="small">{text(i)}</span>
          {i.state === 'problem' && i.photo && onRetry && <button type="button" className="ak-link small" onClick={() => onRetry(i.id)}>{say('Try again', 'إعادة المحاولة')}</button>}
          {i.state === 'done' && onOpen && <button type="button" className="ak-link small" onClick={() => onOpen(i.id)}>{say('Open', 'فتح')}</button>}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- PhotoView
export interface PhotoViewProps { src?: string; alt: string; width: number; height: number; kind?: 'top' | 'stage'; state?: 'shown' | 'loading' | 'deleted' | 'problem'; /** for hours of work: a magnifier follows the mouse, and Alt + Z makes the photo larger */ desk?: boolean }
const FocusLens = lazy(() => import('./lens'));
/** `top` fills the width and scrolls, `stage` shows the whole page. Both can be made larger, moved and turned. */
export function PhotoView({ src, alt, width, height, kind = 'top', state = 'shown', desk }: PhotoViewProps) {
  const say = useSay(), box = useRef<HTMLDivElement>(null), [zoom, setZoom] = useState(1), [turn, setTurn] = useState(0), mouse = useMedia('(hover: hover)');
  const lies = turn % 180 !== 0, w = lies ? height : width, h = lies ? width : height;
  const middle = useRef<{ x: number; y: number }>(undefined);
  // the point that was in the middle stays there
  const resize = (to: number) => {
    const b = box.current!;
    middle.current = { x: (b.scrollLeft + b.clientWidth / 2) / b.scrollWidth, y: (b.scrollTop + b.clientHeight / 2) / b.scrollHeight };
    setZoom(Math.min(5, Math.max(1, to)));
  };
  useLayoutEffect(() => {
    const b = box.current, m = middle.current;
    if (b && m) b.scrollTo(m.x * b.scrollWidth - b.clientWidth / 2, m.y * b.scrollHeight - b.clientHeight / 2);
  }, [zoom]);
  useEffect(() => {
    if (!desk) return;
    const down = (e: KeyboardEvent) => { if (e.altKey && e.code === 'KeyZ' && box.current) { e.preventDefault(); resize(zoom > 1 ? 1 : 2.2); } };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, [desk, zoom]);
  if (state !== 'shown' || !src)
    return <figure className={`ak-photo ak-stage ak-photo--${kind}`}><div className="ak-photo-none"><Line state={state === 'loading' ? 'reading' : 'broken'} length={96} height={22} /><p className="label">{state === 'loading' ? say('Loading the photo', 'تحميل الصورة') : state === 'deleted' ? say('The photo was deleted. The numbers are still here.', 'حُذفت الصورة. الأرقام ما زالت هنا.') : say('The photo did not load.', 'لم تُحمّل الصورة.')}</p></div></figure>;
  const paper = <img src={src} alt={alt} width={width} height={height} draggable={false} style={{ inlineSize: `${(width / w) * 100}%`, transform: `translate(-50%,-50%) rotate(${turn}deg)` }} />;
  return (
    <figure className={`ak-photo ak-stage ak-photo--${kind}`}>
      <div ref={box} className="ak-photo-box" dir="ltr" tabIndex={0} role="group" aria-label={say('The photo. It can be scrolled.', 'الصورة. يمكن تحريكها.')}
        onPointerMove={(e) => { if (e.pointerType === 'mouse' && e.buttons === 1) e.currentTarget.scrollBy(-e.movementX, -e.movementY); }} onDoubleClick={() => resize(zoom > 1 ? 1 : 2.2)}>
        <div className="ak-photo-page" style={{ '--ratio': w / h, '--zoom': zoom }}>{desk && mouse && zoom === 1 && !turn ? <Suspense fallback={paper}><FocusLens src={src} alt={alt} hint={say('Pin the magnifier', 'تثبيت العدسة')} aspectRatio={`${w} / ${h}`} radius={0} /></Suspense> : paper}</div>
      </div>
      <figcaption className="ak-photo-tools" dir="ltr">
        <button type="button" className="ak-iconbtn" aria-label={say('Smaller', 'تصغير')} aria-disabled={zoom === 1} onClick={() => resize(zoom / 1.5)}><Icon name="minus" /></button>
        <button type="button" className="ak-iconbtn" aria-label={say('Larger', 'تكبير')} aria-disabled={zoom === 5} onClick={() => resize(zoom * 1.5)}><Icon name="plus" /></button>
        <button type="button" className="ak-iconbtn" aria-label={say('Turn', 'تدوير')} onClick={() => setTurn((turn + 90) % 360)}><Icon name="turn" /></button>
      </figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------- ReadingProgress
export interface ReadingProgressProps { since: number; done?: boolean; children: (seconds: number) => React.ReactNode }
/** Honest waiting: a moving line, the real seconds, no invented percentage. */
export function ReadingProgress({ since, done, children }: ReadingProgressProps) {
  const say = useSay(), [now, set] = useState(since);
  useEffect(() => { if (done) return; const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t); }, [done]);
  const s = Math.max(0, Math.round((now - since) / 1000));
  return (
    <div className="ak-reading">
      <Line state={done ? 'sure' : 'reading'} height={64} weight={9} />
      <div className="ak-reading-t">{children(s)}{!done && <bdi dir={say('ltr', 'rtl')} className="number-l" aria-hidden="true">{say(`${s} s`, `${s} ث`)}</bdi>}</div>
    </div>
  );
}

// ---------------------------------------------------------------- InvoiceSheet
export interface SheetLine { name: string; quantity: string; price: string; discount?: string; total: string }
export interface Invoice { supplier: string; number?: string; date: string; currency: string; total: string; totalLbp?: string; subtotal: string; vat: string; shipping?: string; rounding?: string; lines: SheetLine[]; approvedBy?: string }
/** What the API gives, as the sheet shows it. 0 means "not on the paper". */
export function sheetOf(v: InvoiceValues<string>): Invoice {
  const maybe = (x: string | null) => (x === null || x === '0' ? undefined : x);
  return {
    supplier: v.supplier ?? '–', number: v.invoice_number ?? undefined, date: v.date ? shortDate(v.date) : '–', currency: v.currency ?? '', total: v.total ?? '', totalLbp: maybe(v.total_lbp),
    subtotal: v.subtotal ?? '', vat: v.tax ?? '', shipping: maybe(v.shipping), rounding: maybe(v.rounding),
    lines: v.lines.map((l) => ({ name: l.description ?? '–', quantity: l.quantity ?? '–', price: l.unit_price ?? '–', discount: maybe(l.discount), total: l.line_total ?? '' })),
  };
}
export interface InvoiceSheetProps { invoice: Invoice; mode?: 'short' | 'full' | 'compare'; other?: Invoice; /** the parts that need an answer: "line 2" */ doubts?: string[]; /** the one that is asked right now */ asked?: string; children?: React.ReactNode }
export function InvoiceSheet({ invoice: v, mode = 'full', other, doubts = [], asked, children }: InvoiceSheetProps) {
  const say = useSay(), lang = useLang();
  const T = { supplier: say('Supplier', 'المورّد'), number: say('Number', 'الرقم'), date: say('Date', 'التاريخ'), total: say('Total', 'المجموع') };
  if (mode === 'compare' && other) {
    const rows: [string, React.ReactNode, React.ReactNode, boolean][] = [
      [T.supplier, <bdi>{v.supplier}</bdi>, <bdi>{other.supplier}</bdi>, v.supplier === other.supplier], [T.number, <bdi dir="ltr">{v.number}</bdi>, <bdi dir="ltr">{other.number}</bdi>, v.number === other.number],
      [T.date, <bdi dir="ltr">{v.date}</bdi>, <bdi dir="ltr">{other.date}</bdi>, v.date === other.date], [T.total, <Money value={v.total} currency={v.currency} />, <Money value={other.total} currency={other.currency} />, same(v.total, other.total)]];
    return <table className="ak-table ak-compare"><thead className="small ak-soft"><tr><td /><th>{say('This one', 'هذه')}</th><th>{say('The other', 'الأخرى')}</th></tr></thead><tbody className="body">{rows.map(([l, a, b, eq], i) => <tr key={i}><td className="small ak-soft">{l}</td>{eq ? <td colSpan={2} className="ak-same">{a}<Line state="sure" height={14} weight={3} /></td> : <><td>{a}</td><td>{b}</td></>}</tr>)}</tbody></table>;
  }
  const mark = (part: string) => doubts.includes(part) && <span className="ak-q" role="img" aria-label={say('not sure', 'غير مؤكد')} data-asked={part === asked || undefined}>{say('?', '؟')}</span>;
  const few = plural(lang, v.lines.length, { en: ['1 line', '# lines'], ar: { zero: 'لا أسطر', one: 'سطر واحد', two: 'سطران', few: '# أسطر', other: '# سطراً' } });
  return (
    <section className="ak-sheet">
      <div className="ak-sheet-h" style={{ '--n': v.total.length + (v.currency === 'USD' ? 1 : 4) }}>
        <p><Money value={v.total} currency={v.currency} size="xl" />{mark('currency')}</p>{(v.totalLbp || mark('total_lbp')) && <p><Money value={v.totalLbp} currency="LBP" />{mark('total_lbp')}</p>}
        <p className="heading"><bdi>{v.supplier}</bdi>{mark('supplier')}</p><p className="body ak-soft"><bdi dir="ltr">{v.date}</bdi>{mark('date')}{(v.number || mark('invoice_number')) && <>{say(', no. ', '، رقم ')}<bdi dir="ltr">{v.number ?? '–'}</bdi>{mark('invoice_number')}</>}</p>
      </div>
      {mode === 'short' ? <details className="ak-more"><summary className="label"><span>{few}{say(', VAT ', '، الضريبة ')}<Money value={v.vat} currency={v.currency} /></span><Icon name="down" size={20} /></summary><Lines v={v} mark={mark} /></details>
        : <><Lines v={v} mark={mark} /><Sums v={v} mark={mark} />{v.approvedBy && <p className="ak-sheet-ok"><StatusChip status="approved" /><span className="small ak-soft">{v.approvedBy}</span></p>}</>}
      {children}
    </section>
  );
}
type Mark = (part: string) => React.ReactNode;
function Lines({ v, mark }: { v: Invoice; mark: Mark }) {
  const places = v.currency === 'LBP' ? 0 : 2;
  return <ul className="ak-lines">{v.lines.map((l, i) => <li key={i}><span className="body"><bdi>{l.name}</bdi>{mark(`line ${i + 1}`)}</span><span className="ak-lines-n" dir="ltr"><span className="small ak-soft">{l.quantity} × {formatNumber(l.price, places)}{l.discount && ` − ${formatNumber(l.discount, places)}`}</span><Money value={l.total} currency={v.currency} bare /></span></li>)}</ul>;
}
function Sums({ v, mark }: { v: Invoice; mark: Mark }) {
  const say = useSay(), row = (name: string, value?: string) => value !== undefined && <div className="body"><dt className="ak-soft">{name}</dt><dd><Money value={value} currency={v.currency} bare /></dd></div>;
  return (
    <dl className="ak-sums">
      {mark('line list') && <div className="body"><dt className="ak-soft">{say('All lines', 'كل الأسطر')}</dt><dd>{mark('line list')}</dd></div>}{row(say('Subtotal', 'المجموع قبل الضريبة'), v.subtotal)}{row(say('VAT', 'الضريبة'), v.vat)}{row(say('Shipping', 'النقل'), v.shipping)}{row(say('Rounding', 'التدوير'), v.rounding)}
      <div className="label"><dt>{say('Total', 'المجموع العام')}{mark('totals')}</dt><dd><Money value={v.total} currency={v.currency} /></dd></div>
    </dl>
  );
}

// ---------------------------------------------------------------- ExcelPanel
export interface ExcelPanelProps { month: string; approved: number; /** of this month, not approved yet */ open: number; totals: { value: string; currency: string }[]; state?: 'ready' | 'making' | 'done' | 'problem'; onDownload?: () => void; /** missing: nothing can be checked now */ onCheck?: () => void }
/** What is in the file, and what is not. */
export function ExcelPanel({ month, approved, open, totals, state = 'ready', onDownload, onCheck }: ExcelPanelProps) {
  const say = useSay(), lang = useLang(), name = monthName(month, lang, false);
  if (!approved) return (
    <div className="ak-excel">
      <p className="body">{say(`Nothing to download: no approved invoices in ${name}.`, `لا شيء للتنزيل: لا فواتير مسجّلة في ${name}.`)}</p>
      {onCheck && <Button kind="primary" onClick={onCheck}>{say('Start checking', 'بدء المراجعة')}</Button>}
    </div>
  );
  return (
    <div className="ak-excel">
      <p className="body ak-soft">{plural(lang, approved, { en: ['# approved invoice', '# approved invoices'], ar: { one: 'فاتورة مسجّلة', two: 'فاتورتان مسجّلتان', few: '# فواتير مسجّلة', other: '# فاتورة مسجّلة' } })}</p>
      <p className="ak-excel-n">{totals.map((t) => <Money key={t.currency} value={t.value} currency={t.currency} size="l" />)}</p>
      {open > 0 && <p className="body">{plural(lang, open, { en: ['# invoice is not approved yet. It is not in the file.', '# invoices are not approved yet. They are not in the file.'], ar: { one: 'فاتورة واحدة لم تُسجَّل بعد، ولن تكون في الملف.', two: 'فاتورتان لم تُسجَّلا بعد، ولن تكونا في الملف.', few: '# فواتير لم تُسجَّل بعد، ولن تكون في الملف.', other: '# فاتورة لم تُسجَّل بعد، ولن تكون في الملف.' } })} {onCheck && <button type="button" className="ak-link body" onClick={onCheck}>{plural(lang, open, { en: ['Check it', 'Check them'], ar: { two: 'مراجعتهما', other: 'مراجعتها' } })}</button>}</p>}
      <Button kind="primary" icon="download" busy={state === 'making'} onClick={onDownload}>{state === 'making' ? say('Making the file', 'تحضير الملف') : say('Download Excel', 'تنزيل Excel')}</Button>
      <p className="ak-excel-ok small" role="status">{state === 'done' && <><Line state="sure" length={36} height={16} weight={4} />{say('The file is in your downloads.', 'الملف في التنزيلات.')}</>}</p>
      {state === 'problem' && <p className="ak-danger-text small" role="alert">{say('The file could not be made. Please try again.', 'لم نتمكّن من تحضير الملف. حاول من جديد من فضلك.')}</p>}
    </div>
  );
}
