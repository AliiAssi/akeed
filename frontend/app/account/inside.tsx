import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { listShops, type ApiError, type Shop } from '../api';
import { leave, useSession } from '../session';
import { Button, Line, Notice } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { SiteFrame } from '../ui/site';
import './account.css';

export const meta = () => [{ title: 'Akeed · أكيد' }, { name: 'robots', content: 'noindex' }];

/** The first page after signing in. The invoices of the shop, and the clients of the accountant, will come here. */
export default function Inside() {
  const say = useSay(), lang = useLang(), go = useNavigate(), now = useSession(), from = useLocation().state as { password_removed?: boolean } | null;
  const [shops, setShops] = useState<Shop[]>(), [problem, setProblem] = useState(false), ended = useRef(false), token = now?.token;
  useEffect(() => { if (now === null) go(`/${lang}/sign-in/`, { replace: true, state: { ended: ended.current } }); }, [now]);
  const ask = () => {
    setProblem(false);
    listShops(token!, new Date().toISOString().slice(0, 7)).then(setShops, (e: ApiError) => {
      if (e.code !== 'unauthorized') return setProblem(true);
      ended.current = true;
      leave();
    });
  };
  useEffect(() => { if (token) ask(); }, [token]);
  if (!now) return <SiteFrame path="app/" className="a-site"><div className="a-inside" /></SiteFrame>;
  const { name, email, role } = now.user;
  return (
    <SiteFrame path="app/" className="a-site" field={
      <div className="a-inside">
        {from?.password_removed && <Notice title={say('You now sign in with Google', 'أصبح دخولك عبر Google')}>{role === 'shop' ? say('The old password is gone, and your accountants were removed: add them again.', 'أُلغيت كلمة السر القديمة وأُزيل المحاسبون: أضفهم من جديد.') : say('The old password is gone.', 'أُلغيت كلمة السر القديمة.')}</Notice>}
        {problem && <Notice tone="problem" title={say('Akeed did not answer.', 'لم يُجب أكيد.')} action={{ label: say('Try again', 'حاول من جديد'), onClick: ask }} />}
        <h1 className="display"><bdi>{role === 'shop' ? shops?.[0]?.name ?? name : name}</bdi></h1>
        <Line state="sure" height={34} weight={7} />
        <p className="lead">{role === 'shop' ? say('Your shop is ready. Its invoices will be on this page.', 'محلّك جاهز. ستكون فواتيره في هذه الصفحة.') : say('Your account is ready. Your clients will be on this page.', 'حسابك جاهز. سيكون زبائنك في هذه الصفحة.')}</p>
        <div className="a-me"><p className="body">{role === 'shop' && <><bdi>{name}</bdi><br /></>}<bdi dir="ltr">{email}</bdi></p><Button onClick={leave}>{say('Sign out', 'تسجيل الخروج')}</Button></div>
      </div>
    } />
  );
}
