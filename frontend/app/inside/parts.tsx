import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { tellInvoice, type Invoice } from '../api';
import { sum } from '../invoice/ask';
import { leave, useSession } from '../session';
import { Button, Dialog, EmptyState, Icon, Line, Money, Notice } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { AppFrame, monthName, RecordList } from '../ui/frames';
import { keepLang, ThemeChoice } from '../ui/site';
import { monthOf, useGo, useInside, usePicture, useShop } from './shop';
import { useUploads } from './uploads';

// Small parts that several pages use after signing in.

export function Loading({ title }: { title: string }) {
  const say = useSay();
  return <AppFrame title={title}><RecordList kind="days" rows={[]} label={say('Loading', 'جارٍ التحميل')} loading /></AppFrame>;
}

/** Nothing came, and nothing old is there to show. */
export function Unreachable({ problem, onAgain, children }: { problem: string; onAgain: () => void; /** what to know without internet */ children?: ReactNode }) {
  const say = useSay(), off = isOff(problem);
  return <EmptyState kind="problem" title={off ? say('No connection to Akeed', 'لا يوجد اتصال بأكيد') : say('Akeed did not answer', 'لم يُجب أكيد')} action={<Button onClick={onAgain}>{say('Try again', 'إعادة المحاولة')}</Button>}>{off ? <>{say('Check the internet.', 'تحقّق من الإنترنت.')} {children}</> : say('Your invoices are safe. Please try again.', 'فواتيرك بأمان. حاول من جديد من فضلك.')}</EmptyState>;
}
export const isOff = (problem?: string) => problem === 'no_connection' || problem === 'too_long';

/** For 8 seconds: where the invoice went, and a way back. */
export function JustApproved({ invoice, atWork }: { invoice: Invoice; /** the next one is open already */ atWork?: boolean }) {
  const say = useSay(), lang = useLang(), go = useGo(), { open, put, setApproved } = useShop(), [problem, setProblem] = useState(false);
  const month = monthName(monthOf(invoice), lang), next = open?.find((i) => i.status !== 'reading');
  useEffect(() => { const t = setTimeout(() => setApproved(undefined), 8000); return () => clearTimeout(t); }, [problem]);
  const undo = () => tellInvoice(invoice.id, 'reopen').then((back) => { put(back); setApproved(undefined); if (atWork) go(`invoices/${back.id}`, { replace: true }); }, () => setProblem(true));
  return (
    <div className={`s-toast ${atWork ? 'is-at-work' : ''}`}>
      <Notice kind="toast" tone={problem ? 'problem' : 'good'} title={problem ? say('That did not work. Open the invoice and press “Reopen”.', 'لم ينجح ذلك. افتح الفاتورة واضغط «إعادة فتح».') : say(`Recorded in ${month}`, `سُجّلت في ${month}`)}
        action={problem ? undefined : { label: say('Undo', 'تراجع'), onClick: undo }} onClose={() => setApproved(undefined)}>
        {next && !problem && !atWork && <button type="button" className="ak-notice-a label" onClick={() => { setApproved(undefined); go(`invoices/${next.id}`); }}>{say('Next one', 'التالية')}</button>}
      </Notice>
    </div>
  );
}

/** The button at the end of the header, and what it opens: language, colours, signing out. */
export function MeButton() {
  const say = useSay(), [open, setOpen] = useState(false);
  return <><Me open={open} onClose={() => setOpen(false)} /><button type="button" className="ak-iconbtn" aria-label={say('Account and settings', 'الحساب والإعدادات')} onClick={() => setOpen(true)}><Icon name="person" /></button></>;
}
function Me({ open, onClose }: { open: boolean; onClose: () => void }) {
  const say = useSay(), lang = useLang(), other = say('ar', 'en'), go = useGo(), { user, uploads } = useInside(), { pathname, search } = useLocation();
  const waiting = useUploads(uploads).list.filter((u) => u.state === 'waiting' || u.state === 'sending').length;
  return (
    <Dialog title={user.name} open={open} onClose={onClose} actions={<Button onClick={() => leave()}>{say('Sign out', 'تسجيل الخروج')}</Button>}>
      <div className="s-me">
        <p className="body"><bdi dir="ltr">{user.email}</bdi></p>
        {user.role === 'shop' && <Button icon="people" onClick={() => go('accountants/')}>{say('Who sees your invoices', 'من يرى فواتيرك')}</Button>}
        <a className="label" href={pathname.replace(/^\/../, `/${other}`) + search} lang={other} dir={say('rtl', 'ltr')} onClick={() => keepLang(other)}>{say('العربية', 'English')}</a>
        <ThemeChoice />
        {waiting > 0 && <p className="body">{plural(lang, waiting, {
          en: ['# photo is not sent yet. It stays on this device until you sign in again.', '# photos are not sent yet. They stay on this device until you sign in again.'],
          ar: { one: 'صورة واحدة لم تُرسل بعد. تبقى على هذا الجهاز حتى تدخل من جديد.', two: 'صورتان لم تُرسلا بعد. تبقيان على هذا الجهاز حتى تدخل من جديد.', few: '# صور لم تُرسل بعد. تبقى على هذا الجهاز حتى تدخل من جديد.', other: '# صورة لم تُرسل بعد. تبقى على هذا الجهاز حتى تدخل من جديد.' },
        })}</p>}
      </div>
    </Dialog>
  );
}

/** Said once, after a password account was opened with Google. */
export function PasswordRemoved() {
  const say = useSay(), go = useGo(), from = useLocation().state as { password_removed?: boolean } | null, shop = useSession()?.user.role === 'shop';
  if (!from?.password_removed) return null;
  return <Notice title={say('You now sign in with Google', 'أصبح دخولك عبر Google')} action={shop ? { label: say('Add them', 'إضافتهم'), onClick: () => go('accountants/') } : undefined}>{shop ? say('The old password is gone, and your accountants were removed: add them again.', 'أُلغيت كلمة السر القديمة وأُزيل المحاسبون: أضفهم من جديد.') : say('The old password is gone.', 'أُلغيت كلمة السر القديمة.')}</Notice>;
}

/** Asks once more before something that is hard to undo. */
export function Sure({ open, busy, calm, title, yes, onYes, onClose, children }: { open: boolean; busy: boolean; calm?: boolean; title: string; yes: string; onYes: () => void; onClose: () => void; children: ReactNode }) {
  const say = useSay();
  return <Dialog title={title} open={open} onClose={onClose} actions={<><Button kind={calm ? 'primary' : 'danger'} busy={busy} onClick={onYes}>{yes}</Button><Button kind="quiet" onClick={onClose}>{say('Cancel', 'إلغاء')}</Button></>}><p className="body">{children}</p></Dialog>;
}

/** One number for each currency. They are never added together. */
export function Sums({ invoices, month, children }: { invoices: Invoice[]; month: string; /** instead of "3 approved" */ children?: ReactNode }) {
  const lang = useLang(), order = ['USD', 'LBP'], place = (c: string) => (order.indexOf(c) + 1 || 9);
  const currencies = [...new Set(invoices.map((i) => i.values.currency!))].sort((a, b) => place(a) - place(b) || a.localeCompare(b));
  const sums = currencies.map((c) => ({ currency: c, value: sum(invoices.filter((i) => i.values.currency === c).map((i) => i.values.total)) ?? '' }));
  if (!sums.length) sums.push({ currency: 'USD', value: '0' });
  return (
    <div className="s-sums" key={month}>
      {sums.map(({ currency, value }, i) => <p key={currency} style={{ '--n': value.length + 3 }} className={i ? '' : 's-first'}><Money value={value} currency={currency} size={i ? 'l' : 'xl'} /></p>)}
      <Line state={invoices.length ? 'sure' : 'ready'} height={26} weight={6} />
      <p className="label">{children ?? plural(lang, invoices.length, { en: ['# approved', '# approved'], ar: { zero: 'لا فواتير مسجّلة', one: 'فاتورة مسجّلة', two: 'فاتورتان مسجّلتان', few: '# فواتير مسجّلة', other: '# فاتورة مسجّلة' } })}</p>
    </div>
  );
}

/** The photo loads only when it comes into view: each one can be 700 KB. */
export function Thumb({ invoice: { id, has_photo, values } }: { invoice: Invoice }) {
  const say = useSay(), box = useRef<HTMLSpanElement>(null), [seen, setSeen] = useState(false), picture = usePicture(seen && has_photo ? id : undefined);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setSeen(true); watch.disconnect(); } }, { rootMargin: '0px 80px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const name = values.supplier ?? say('Not read', 'لم تُقرأ');
  return <span ref={box} className="ak-thumb ak-stage">{picture ? <img src={picture.url} alt={values.supplier ?? ''} /> : (picture === null || !has_photo) && <bdi className="label">{name}</bdi>}</span>;
}

/** WhatsApp and the others through the phone's own window. A computer copies. */
export function Share({ text }: { text: string }) {
  const say = useSay(), [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard.writeText(text).then(() => setCopied(true), () => { /* the text is on the page */ }); };
  return (
    <div className="ak-row">
      {'share' in navigator && <Button icon="share" onClick={() => { void navigator.share({ text }).catch(() => { /* closed without sending */ }); }}>{say('Share', 'مشاركة')}</Button>}
      <Button icon={copied ? 'check' : 'copy'} onClick={copy}><span role="status">{copied ? say('Copied', 'نُسخ') : say('Copy', 'نسخ')}</span></Button>
    </div>
  );
}
