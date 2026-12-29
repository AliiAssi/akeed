import { Navigate, Outlet, useParams } from 'react-router';
import { Button, EmptyState } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { AppFrame } from '../ui/frames';
import { JustApproved } from './parts';
import { ShopContext, useFresh, useGo, useInside, useShopState } from './shop';

/** Around every page of one client: the same as a shop sees, for its accountant. */
export default function Client() {
  const lang = useLang(), id = Number(useParams().shop), { user } = useInside();
  return user.role === 'shop' ? <Navigate to={`/${lang}/app/`} replace /> : <One key={id} id={id} />;
}

function One({ id }: { id: number }) {
  const say = useSay(), go = useGo(), state = useShopState(useInside(), id), atList = useFresh(state), { approved, problem } = state;
  if (problem === 'not_found') return (
    <AppFrame title="" back={() => go()}>
      <EmptyState kind="missing" title={say('You do not see this shop', 'لا يمكنك رؤية هذا المحل')} action={<Button onClick={() => go()}>{say('Your clients', 'زبائنك')}</Button>}>{say('Ask its owner to add your email again.', 'اطلب من صاحبه إضافة بريدك من جديد.')}</EmptyState>
    </AppFrame>
  );
  return <ShopContext value={state}><Outlet />{approved && <JustApproved key={approved.id} invoice={approved} atWork={!atList} />}</ShopContext>;
}
