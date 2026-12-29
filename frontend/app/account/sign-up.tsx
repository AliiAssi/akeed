import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { signUp, type Role } from '../api';
import { PHOTO, SAMPLES } from '../home/samples';
import { publicMeta } from '../meta';
import { Icon } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { SiteFrame } from '../ui/site';
import { AccountPage } from './account';

export const meta = publicMeta('sign-up/',
  ['Create an Akeed account', 'For shops that photograph their suppliers’ invoices, and for the accountants who check them.'],
  ['إنشاء حساب في أكيد', 'للمحلات التي تصوّر فواتير المورّدين، وللمحاسبين الذين يراجعونها.']);

const never = () => () => {};
/** First who you are, then the form. The answer is in the address (?role=shop), so "back" works. */
export default function SignUp() {
  const say = useSay(), lang = useLang(), [query] = useSearchParams(), here = useSyncExternalStore(never, () => true, () => false);
  const asked = here ? query.get('role') : null, role = asked === 'shop' || asked === 'accountant' ? asked : undefined;
  useLayoutEffect(() => { document.documentElement.classList.remove('has-step'); }, []); // see FIRST_SCRIPT
  const last = useRef<Role | undefined | null>(null);
  useEffect(() => {
    if (last.current !== null && last.current !== role) { scrollTo({ top: 0, behavior: 'instant' }); document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }); }
    last.current = role;
  }, [role]);
  if (!role) return <WhoAreYou />;
  const shop = role === 'shop';
  return (
    <AccountPage
      key={role} path={`sign-up/?role=${role}`} role={role} button={say('Create account', 'إنشاء الحساب')}
      title={shop ? say('Your shop', 'محلّك') : say('Your account', 'حسابك')}
      parts={shop ? ['shop_name', 'name', 'email', 'password'] : ['name', 'email', 'password']}
      send={({ shop_name, ...account }) => signUp({ ...account, role, ...(shop && { shop_name }) })}
      above={<p className="body">{shop ? say('For a shop.', 'لمحل.') : say('For an accountant.', 'لمحاسب.')} <Link className="label" to={`/${lang}/sign-up/`}>{say('Change', 'تغيير')}</Link></p>}
      below={<p className="body">{say('Already have an account?', 'لديك حساب من قبل؟')} <Link className="label" to={`/${lang}/sign-in/`}>{say('Sign in', 'سجّل الدخول')}</Link></p>}
    />
  );
}

/** One invoice lies between the two people. The half that is pressed becomes the side of the form. */
function WhoAreYou() {
  const say = useSay(), lang = useLang();
  const grow = (e: MouseEvent<HTMLAnchorElement>) => { e.currentTarget.style.viewTransitionName = 'side'; };
  const half = (role: Role, title: string, text: string) => (
    <Link className={`a-half is-${role}`} to={`/${lang}/sign-up/?role=${role}`} viewTransition onClick={grow}>
      <span className="a-half-t">{title}</span><span className="lead a-half-w">{text}</span><Icon name="forward" size={32} />
    </Link>
  );
  return (
    <SiteFrame path="sign-up/" className="a-site">
      <section className="a-who">
        <div className="a-who-head">
          <h1 className="title" tabIndex={-1}>{say('Who are you?', 'من أنت؟')}</h1>
          <p className="body">{say('Already have an account?', 'لديك حساب من قبل؟')} <Link className="label" to={`/${lang}/sign-in/`}>{say('Sign in', 'سجّل الدخول')}</Link></p>
        </div>
        <div className="a-halves">
          {half('shop', say('I have a shop', 'لديّ محل'), say('I photograph my suppliers’ invoices.', 'أصوّر فواتير المورّدين.'))}
          {half('accountant', say('I am an accountant', 'أنا محاسب'), say('I check my clients’ invoices.', 'أراجع فواتير زبائني.'))}
          <img src={SAMPLES[lang === 'ar' ? 0 : 1].photo} alt="" {...PHOTO} />
        </div>
      </section>
    </SiteFrame>
  );
}
