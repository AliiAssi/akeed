import { useLayoutEffect, useState } from 'react';
import type { Invoice } from '../api';
import { Button, Line, StatusChip } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { Digit } from '../ui/digit';
import { AppFrame, monthName, MonthPicker, RecordList } from '../ui/frames';
import { PhotoInput } from '../ui/invoice';
import Clients from './clients';
import { Excel } from './download';
import { isOff, MeButton, PasswordRemoved, Sums, Thumb, Unreachable } from './parts';
import { lastMonths, monthOf, thisMonth, useGo, useInside, useShop } from './shop';
import { useUploads, type Upload } from './uploads';

/** The first page after signing in. */
export default function Home() {
  return useInside().user.role === 'shop' ? <ShopHome /> : <Clients />;
}

/** The month in one number, what needs somebody, and what is recorded. */
function ShopHome() {
  const say = useSay(), lang = useLang(), go = useGo(), { shop, open, recorded, month, setMonth, problem, load, uploads, scroll } = useShop();
  const { list, offline } = useUploads(uploads, shop?.id), waiting = list.filter((u) => u.state !== 'sent');
  // back from an invoice: to the same place in the list
  useLayoutEffect(() => { scrollTo({ top: scroll.current, behavior: 'instant' }); return () => { scroll.current = window.scrollY; }; }, []);
  const add = (files: File[]) => { uploads.add(shop!.id, files); go('add/'); };
  const loading = !open || !recorded, some = !loading && (recorded.length > 0 || open.some((i) => monthOf(i) === month)), [excel, setExcel] = useState(false);
  const need = (open?.length ?? 0) + waiting.length;
  return (
    <AppFrame className="s-home" title={shop?.name ?? ''} offline={(offline || isOff(problem)) && !loading} bar={shop && <PhotoInput onPhotos={add} />} actions={<MeButton />}>
      <h1 className="ak-sr">{say('Invoices', 'الفواتير')}</h1>
      <section className="s-month ak-site-field" aria-label={say('The month', 'الشهر')}>
        <div className="s-top"><MonthPicker month={month} months={lastMonths(month)} onChange={setMonth} />{some && <Button kind="quiet" size="control" icon="excel" onClick={() => setExcel(true)}>Excel</Button>}</div>
        {recorded ? <Sums invoices={recorded} month={month} /> : <Line state="ready" height={92} weight={10} length={220} />}
        <div className="s-add"><Button kind="primary" icon="plus" onClick={() => go('add/')}>{say('Add invoices', 'إضافة فواتير')}</Button></div>
      </section>
      <div className="s-sheet">
        <PasswordRemoved />
        {problem && loading ? <Unreachable problem={problem} onAgain={() => void load()}>{say('Photos you take now are kept on this device.', 'الصور التي تلتقطها الآن تبقى محفوظة على هذا الجهاز.')}</Unreachable>
          : loading ? <RecordList kind="days" rows={[]} label={say('Loading', 'جارٍ التحميل')} loading />
          : <>
            {need > 0 && (
              <section className="s-need">
                <h2 className="heading">{plural(lang, need, { en: ['# needs you', '# need you'], ar: { one: 'فاتورة تنتظرك', two: 'فاتورتان تنتظرانك', few: '# فواتير تنتظرك', other: '# فاتورة تنتظرك' } })}</h2>
                <ul className="ak-strip" aria-label={say('Invoices that need you', 'فواتير تنتظرك')}>
                  {waiting.map((u) => <li key={u.key}><button type="button" onClick={() => go('add/')}><span className="ak-thumb ak-stage">{u.photo && <img src={u.photo.url} alt="" />}</span><span className="label ak-soft"><OnTheWay upload={u} /></span></button></li>)}
                  {open.map((i) => <li key={i.id}><button type="button" onClick={() => go(`invoices/${i.id}`)}><Thumb invoice={i} /><StatusChip status={i.status} /></button></li>)}
                </ul>
              </section>
            )}
            {recorded.length > 0 && <RecordList kind="days" label={say('Approved invoices', 'الفواتير المسجّلة')} rows={newestFirst(recorded).map((i) => ({ id: String(i.id), supplier: i.values.supplier, date: day(i, lang, say('Today', 'اليوم')), total: i.values.total, currency: i.values.currency, status: i.status }))} onOpen={(id) => go(`invoices/${id}`)} />}
            {!recorded.length && <Nothing first={!need} month={month} />}
          </>}
      </div>
      <Excel open={excel} onClose={() => setExcel(false)} />
    </AppFrame>
  );
}

const newestFirst = (list: Invoice[]) => [...list].sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? '') || b.id - a.id);
function day({ values: { date } }: Invoice, lang: 'ar' | 'en', today: string) {
  const now = new Date(), at = new Date(`${date}T00:00:00`);
  if (at.toDateString() === now.toDateString()) return today;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' }).format(at);
}
function Nothing({ first, month }: { first: boolean; month: string }) {
  const say = useSay(), lang = useLang(), now = month === thisMonth(), name = monthName(month, lang, false);
  return (
    <div className={`s-nothing ${first && now ? 'is-first' : ''}`}>
      {first && now && <Digit rock />}
      <p className={first && now ? 'title' : 'body ak-soft'}>{first && now ? say('Photograph an invoice. You will see its total here.', 'صوّر فاتورة. سيظهر مجموعها هنا.') : say(`No approved invoices in ${name}.`, `لا فواتير مسجّلة في ${name}.`)}</p>
    </div>
  );
}

function OnTheWay({ upload: { state, percent } }: { upload: Upload }) {
  const say = useSay();
  return { preparing: say('Preparing', 'تحضير'), waiting: say('Not sent yet', 'لم تُرسل بعد'), sending: say(`Sending ${percent}%`, `إرسال ${percent}%`), sent: '', problem: say('Not sent', 'لم تُرسل') }[state];
}

