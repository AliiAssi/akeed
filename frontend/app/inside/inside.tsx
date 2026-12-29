import { useEffect, useRef } from 'react';
import { Navigate, Outlet, PrefetchPageLinks, useLocation, useNavigate } from 'react-router';
import type { User } from '../api';
import { hasEnded, useSession } from '../session';
import { useLang } from '../ui/core';
import '../account/account.css'; // signing out must work without internet too, and it ends on "Sign in"
import '../invoice/invoice.css';
import './inside.css';
import { JustApproved, Loading } from './parts';
import { InsideContext, ShopContext, useFresh, useInside, useInsideState, useShopState } from './shop';

export const meta = () => [{ title: 'Akeed · أكيد' }, { name: 'robots', content: 'noindex' }];

/** Around every page after signing in. Nobody signed in: to "Sign in", and from there back to this page. */
export default function Inside() {
  const lang = useLang(), go = useNavigate(), now = useSession(), { pathname } = useLocation(), was = useRef(false);
  useEffect(() => {
    if (now) was.current = true;
    if (now !== null) return;
    const left = was.current && !hasEnded(); // the person pressed "Sign out"
    go(`/${lang}/sign-in/`, { replace: true, state: { ended: hasEnded(), to: left ? undefined : pathname } });
  }, [now]);
  if (!now) return <Loading title="" />;
  return <Person key={now.user.id} user={now.user} />;
}

function Person({ user }: { user: User }) {
  const lang = useLang(), state = useInsideState(user), { pathname } = useLocation();
  // an accountant has no shop of their own
  const ofShop = /\/app\/(add|accountants)\/?$/.test(pathname);
  return <InsideContext value={state}>{user.role === 'shop' ? <InsideShop /> : ofShop ? <Navigate to={`/${lang}/app/`} replace /> : <Outlet />}</InsideContext>;
}

function InsideShop() {
  const lang = useLang(), state = useShopState(useInside()), atList = useFresh(state), { approved } = state;
  return (
    <ShopContext value={state}>
      <Outlet />
      {/* these pages must open without internet too: a photo can be taken anywhere */}
      <PrefetchPageLinks page={`/${lang}/app/add/`} />
      <PrefetchPageLinks page={`/${lang}/app/invoices/1`} />
      <PrefetchPageLinks page={`/${lang}/app/settings/`} />
      <PrefetchPageLinks page={`/${lang}/sign-in/`} />
      {approved && atList && <JustApproved key={approved.id} invoice={approved} />}
    </ShopContext>
  );
}
