import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Invoice } from '../api';
import { sum } from '../invoice/ask';
import { Button, EmptyState, Icon, Line, Money, StatusChip } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { Digit } from '../ui/digit';
import { AppFrame, monthName, MonthPicker, RecordList } from '../ui/frames';
import { PhotoInput } from '../ui/invoice';
import { Me, PasswordRemoved } from './parts';
import { thisMonth, useGo, usePicture, useShop } from './shop';
import { useUploads, type Upload } from './uploads';

/** The month in one number, what needs somebody, and what is recorded. */
export default function Home() {
  const say = useSay(), lang = useLang(), go = useGo(), { shop, open, recorded, month, setMonth, problem, load, uploads, scroll } = useShop();
  const { list, offline } = useUploads(uploads), waiting = list.filter((u) => u.state !== 'sent'), [me, setMe] = useState(false);
  // back from an invoice: to the same place in the list
  useLayoutEffect(() => { scrollTo({ top: scroll.current, behavior: 'instant' }); return () => { scroll.current = window.scrollY; }; }, []);
  const add = (files: File[]) => { uploads?.add(files); go('add/'); };
  const off = offline || problem === 'no_connection' || problem === 'too_long', loading = !open || !recorded;
  const need = (open?.length ?? 0) + waiting.length;
  return (
    <AppFrame className="s-home" title={shop?.name ?? ''} offline={off && !loading} bar={shop && <PhotoInput onPhotos={add} />}
      actions={<button type="button" className="ak-iconbtn" aria-label={say('Account and settings', 'الحساب والإعدادات')} onClick={() => setMe(true)}><Icon name="person" /></button>}>
      <h1 className="ak-sr">{say('Invoices', 'الفواتير')}</h1>
      <section className="s-month ak-site-field" aria-label={say('The month', 'الشهر')}>
        <MonthPicker month={month} months={lastMonths(month)} onChange={setMonth} />
        {recorded ? <Sums invoices={recorded} month={month} /> : <Line state="ready" height={92} weight={10} length={220} />}
        <div className="s-add"><Button kind="primary" icon="plus" onClick={() => go('add/')}>{say('Add invoices', 'إضافة فواتير')}</Button></div>
      </section>
      <div className="s-sheet">
        <PasswordRemoved />
        {problem && loading ? <EmptyState kind="problem" title={off ? say('No connection to Akeed', 'لا يوجد اتصال بأكيد') : say('Akeed did not answer', 'لم يُجب أكيد')} action={<Button onClick={() => void load()}>{say('Try again', 'إعادة المحاولة')}</Button>}>{off ? say('Check the internet. Photos you take now are kept on this device.', 'تحقّق من الإنترنت. الصور التي تلتقطها الآن تبقى محفوظة على هذا الجهاز.') : say('Your invoices are safe. Please try again.', 'فواتيرك بأمان. حاول من جديد من فضلك.')}</EmptyState>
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
      {shop && <Me open={me} onClose={() => setMe(false)} />}
    </AppFrame>
  );
}

const newestFirst = (list: Invoice[]) => [...list].sort((a, b) => (b.values.date ?? '').localeCompare(a.values.date ?? '') || b.id - a.id);
function day({ values: { date } }: Invoice, lang: 'ar' | 'en', today: string) {
  const now = new Date(), at = new Date(`${date}T00:00:00`);
  if (at.toDateString() === now.toDateString()) return today;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' }).format(at);
}
/** The last 12, and the chosen one if it is older or still to come. */
function lastMonths(chosen: string) {
  const d = new Date(`${thisMonth()}-15T12:00:00Z`), list = Array.from({ length: 12 }, (_, i) => { const m = new Date(d); m.setUTCMonth(d.getUTCMonth() - i); return m.toISOString().slice(0, 7); });
  return [...new Set([...list, chosen])].sort().reverse();
}

/** One number for each currency. They are never added together. */
function Sums({ invoices, month }: { invoices: Invoice[]; month: string }) {
  const lang = useLang(), order = ['USD', 'LBP'], place = (c: string) => (order.indexOf(c) + 1 || 9);
  const currencies = [...new Set(invoices.map((i) => i.values.currency!))].sort((a, b) => place(a) - place(b) || a.localeCompare(b));
  const sums = currencies.map((c) => ({ currency: c, value: sum(invoices.filter((i) => i.values.currency === c).map((i) => i.values.total)) ?? '' }));
  if (!sums.length) sums.push({ currency: 'USD', value: '0' });
  return (
    <div className="s-sums" key={month}>
      {sums.map(({ currency, value }, i) => <p key={currency} style={{ '--n': value.length + 3 }} className={i ? '' : 's-first'}><Money value={value} currency={currency} size={i ? 'l' : 'xl'} /></p>)}
      <Line state={invoices.length ? 'sure' : 'ready'} height={26} weight={6} />
      <p className="label">{plural(lang, invoices.length, { en: ['# approved', '# approved'], ar: { zero: 'لا فواتير مسجّلة', one: 'فاتورة مسجّلة', two: 'فاتورتان مسجّلتان', few: '# فواتير مسجّلة', other: '# فاتورة مسجّلة' } })}</p>
    </div>
  );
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

/** The photo loads only when it comes into view: each one can be 700 KB. */
function Thumb({ invoice: { id, has_photo, values } }: { invoice: Invoice }) {
  const say = useSay(), box = useRef<HTMLSpanElement>(null), [seen, setSeen] = useState(false), picture = usePicture(seen && has_photo ? id : undefined);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setSeen(true); watch.disconnect(); } }, { rootMargin: '0px 80px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const name = values.supplier ?? say('Not read', 'لم تُقرأ');
  return <span ref={box} className="ak-thumb ak-stage">{picture ? <img src={picture.url} alt={values.supplier ?? ''} /> : (picture === null || !has_photo) && <bdi className="label">{name}</bdi>}</span>;
}
