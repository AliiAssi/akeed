import { useEffect, useRef, useState } from 'react';
import type { InvoiceStatus } from '../api';
import { Button, Choice, Line } from '../ui/base';
import { plural, shortDate, useLang, useMedia, useSay } from '../ui/core';
import { AppFrame, monthName, MonthPicker, RecordList } from '../ui/frames';
import { PhotoInput, PhotoView } from '../ui/invoice';
import './desk.css';
import { Excel } from './download';
import { isOff, MeButton, Sums, Unreachable } from './parts';
import { byDate, lastMonths, monthOf, queueOf, useGo, usePicture, useShop, WIDE } from './shop';
import { useUploads } from './uploads';

/** One month of one client. */
export default function Month() {
  const say = useSay(), lang = useLang(), go = useGo(), { shop, open, recorded, month, setMonth, problem, load, uploads } = useShop(), wide = useMedia(WIDE);
  const { list, offline } = useUploads(uploads, shop?.id), waiting = list.filter((u) => u.state !== 'sent').length;
  const [tab, setTab] = useState<string>(), [near, setNear] = useState<string>(), [excel, setExcel] = useState(false), page = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollTo({ top: 0, behavior: 'instant' }); }, []);
  const change = (next: string) => { setMonth(next); setTab(undefined); };

  const loading = !open || !recorded, all = loading ? [] : byDate([...open.filter((i) => monthOf(i) === month), ...recorded]), queue = queueOf(open, month);
  const of = (status: InvoiceStatus) => all.filter((i) => i.status === status), failed = of('failed').length;
  const now = tab ?? (of('needs_check').length ? 'needs_check' : 'all'), rows = now === 'all' ? all : of(now as InvoiceStatus);
  const chosen = rows.find((i) => String(i.id) === near) ?? rows[0], complete = all.length > 0 && all.length === recorded?.length;

  // ↑ and ↓ go from row to row, Enter opens
  useEffect(() => {
    if (!wide) return;
    const down = (e: KeyboardEvent) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, at = document.activeElement;
      if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
      const buttons = [...page.current!.querySelectorAll<HTMLElement>('tbody button')], i = buttons.indexOf(at as HTMLElement);
      if ((i < 0 && at !== document.body) || !buttons.length) return;
      e.preventDefault();
      buttons[Math.min(buttons.length - 1, Math.max(0, i + step))]!.focus();
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, [wide]);

  const add = (files: File[]) => { uploads.add(shop!.id, files); go('add/'); };
  return (
    <AppFrame className="s-home d-month" title={shop?.name ?? ''} back={() => go('/')} offline={(offline || isOff(problem)) && !loading} actions={<MeButton />} bar={shop && <PhotoInput onPhotos={add} />}>
      <h1 className="ak-sr">{shop?.name}</h1>
      <section className="s-month ak-site-field" aria-label={say('The month', 'الشهر')}>
        <MonthPicker month={month} months={lastMonths(month)} onChange={change} />
        {loading ? <Line state="ready" height={92} weight={10} length={220} />
          : <Sums invoices={recorded} month={month}>{complete ? say('The month is complete.', 'اكتمل هذا الشهر.') : all.length ? say(`${recorded.length} of ${all.length} approved so far`, `${recorded.length} من ${all.length} مسجّلة حتى الآن`) : say(`Nothing received in ${monthName(month, lang, false)}.`, `لم تصل فواتير في ${monthName(month, lang, false)}.`)}</Sums>}
        <div className="d-go">
          {queue[0] && <Button kind="primary" onClick={() => go(`invoices/${queue[0]!.id}`)}>{say('Start checking', 'بدء المراجعة')}</Button>}
          <div className="s-add"><Button kind={queue[0] || recorded?.length ? 'secondary' : 'primary'} icon="plus" onClick={() => go('add/')}>{say('Add invoices', 'إضافة فواتير')}</Button></div>
          {all.length > 0 && <Button kind={!queue[0] && recorded?.length ? 'primary' : 'secondary'} icon="excel" onClick={() => setExcel(true)}>Excel</Button>}
        </div>
      </section>
      <div className="s-sheet">
        {problem && loading ? <Unreachable problem={problem} onAgain={() => void load()} />
          : loading ? <RecordList kind="table" rows={[]} label={say('Loading', 'جارٍ التحميل')} loading />
          : <>
            {waiting > 0 && <p className="body">{plural(lang, waiting, { en: ['# photo is on its way.', '# photos are on their way.'], ar: { one: 'صورة واحدة في الطريق.', two: 'صورتان في الطريق.', few: '# صور في الطريق.', other: '# صورة في الطريق.' } })} <button type="button" className="ak-link body" onClick={() => go('add/')}>{say('Show', 'عرض')}</button></p>}
            {all.length > 0 && (
              <div ref={page} className="d-list">
                <Choice kind="tabs" label={say('Show', 'عرض')} value={now} onChange={setTab} options={[
                  { value: 'needs_check', label: say('To check', 'للمراجعة'), count: of('needs_check').length },
                  { value: 'ready', label: say('Ready', 'جاهزة'), count: of('ready').length },
                  ...(failed ? [{ value: 'failed', label: say('Not read', 'لم تُقرأ'), count: failed }] : []),
                  { value: 'approved', label: say('Approved', 'مسجّلة'), count: recorded.length },
                  { value: 'all', label: say('All', 'الكل'), count: all.length },
                ]} />
                {rows.length ? <RecordList kind="table" label={say('Invoices', 'الفواتير')} chosen={wide ? String(chosen!.id) : undefined} onNear={setNear} onOpen={(id) => go(`invoices/${id}`)}
                  rows={rows.map(({ id, status, values: v }) => ({ id: String(id), supplier: v.supplier, number: v.invoice_number, date: v.date ? shortDate(v.date) : undefined, total: v.total, currency: v.currency, status }))} />
                  : <p className="body ak-soft">{say('Nothing here now.', 'لا شيء هنا الآن.')}</p>}
                {wide && chosen && <Look id={chosen.id} has={chosen.has_photo} />}
              </div>
            )}
          </>}
      </div>
      <Excel open={excel} onClose={() => setExcel(false)} />
    </AppFrame>
  );
}

/** The paper of the row, so that it is known before it is opened. Waits a moment: the mouse passes over many rows. */
function Look({ id, has }: { id: number; has: boolean }) {
  const say = useSay(), [at, setAt] = useState(id), picture = usePicture(has && at === id ? id : undefined);
  useEffect(() => { const t = setTimeout(() => setAt(id), 150); return () => clearTimeout(t); }, [id]);
  return <div className="d-look"><PhotoView key={id} src={picture?.url} state={picture ? 'shown' : !has ? 'deleted' : picture === null ? 'problem' : 'loading'} alt={say('The invoice', 'الفاتورة')} width={picture?.width ?? 1} height={picture?.height ?? 1} kind="stage" /></div>;
}
