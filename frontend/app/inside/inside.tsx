import { useEffect, useState } from 'react';
import { Outlet, PrefetchPageLinks, useLocation, useNavigate } from 'react-router';
import { tellInvoice, type Invoice, type User } from '../api';
import { hasEnded, leave, useSession } from '../session';
import { Button, Line, Notice } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { monthName } from '../ui/frames';
import { SiteFrame } from '../ui/site';
import '../account/account.css';
import './inside.css';
import { Loading, PasswordRemoved } from './parts';
import { monthOf, ShopContext, useGo, usePoll, useShop, useShopState } from './shop';

export const meta = () => [{ title: 'Akeed · أكيد' }, { name: 'robots', content: 'noindex' }];

/** Around every page after signing in. Nobody signed in: to "Sign in". */
export default function Inside() {
  const lang = useLang(), go = useNavigate(), now = useSession();
  useEffect(() => { if (now === null) go(`/${lang}/sign-in/`, { replace: true, state: { ended: hasEnded() } }); }, [now]);
  if (!now) return <Loading title="" />;
  return now.user.role === 'shop' ? <InsideShop key={now.user.id} user={now.user} /> : <Accountant user={now.user} />;
}

function InsideShop({ user }: { user: User }) {
  const lang = useLang(), state = useShopState(user), { open, month, load, askReading, approved } = state, { pathname } = useLocation();
  const atList = /\/app\/(add\/?)?$/.test(pathname);
  useEffect(() => { if (atList || !open) void load(); }, [atList, month]);
  // A phone keeps a page open for days
  useEffect(() => {
    if (!atList) return;
    const seen = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  });
  usePoll(atList && !!open?.some((i) => i.status === 'reading'), askReading);
  return (
    <ShopContext value={state}>
      <Outlet />
      {/* these pages must open without internet too: a photo can be taken anywhere */}
      <PrefetchPageLinks page={`/${lang}/app/add/`} />
      <PrefetchPageLinks page={`/${lang}/app/invoices/1`} />
      {approved && atList && <JustApproved key={approved.id} invoice={approved} />}
    </ShopContext>
  );
}

/** For 8 seconds: where the invoice went, and a way back. */
function JustApproved({ invoice }: { invoice: Invoice }) {
  const say = useSay(), lang = useLang(), go = useGo(), { open, put, setApproved } = useShop(), [problem, setProblem] = useState(false);
  const month = monthName(monthOf(invoice), lang), next = open?.find((i) => i.status !== 'reading');
  useEffect(() => { const t = setTimeout(() => setApproved(undefined), 8000); return () => clearTimeout(t); }, [problem]);
  const undo = () => tellInvoice(invoice.id, 'reopen').then((back) => { put(back); setApproved(undefined); }, () => setProblem(true));
  return (
    <div className="s-toast">
      <Notice kind="toast" tone={problem ? 'problem' : 'good'} title={problem ? say('That did not work. Open the invoice and press “Reopen”.', 'لم ينجح ذلك. افتح الفاتورة واضغط «إعادة فتح».') : say(`Recorded in ${month}`, `سُجّلت في ${month}`)}
        action={problem ? undefined : { label: say('Undo', 'تراجع'), onClick: undo }} onClose={() => setApproved(undefined)}>
        {next && !problem && <button type="button" className="ak-notice-a label" onClick={() => { setApproved(undefined); go(`invoices/${next.id}`); }}>{say('Next one', 'التالية')}</button>}
      </Notice>
    </div>
  );
}

/** The pages for accountants come later. */
function Accountant({ user: { name, email } }: { user: User }) {
  const say = useSay();
  return (
    <SiteFrame path="app/" className="a-site" field={
      <div className="a-inside">
        <PasswordRemoved />
        <h1 className="display"><bdi>{name}</bdi></h1>
        <Line state="sure" height={34} weight={7} />
        <p className="lead">{say('Your account is ready. Your clients will be on this page.', 'حسابك جاهز. سيكون زبائنك في هذه الصفحة.')}</p>
        <div className="a-me"><p className="body"><bdi dir="ltr">{email}</bdi></p><Button onClick={() => leave()}>{say('Sign out', 'تسجيل الخروج')}</Button></div>
      </div>
    } />
  );
}
