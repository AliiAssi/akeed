import { useSyncExternalStore, type ReactNode } from 'react';
import { Choice, Logo } from './base';
import { useSession } from '../session';
import { useLang, useSay } from './core';

// ---------------------------------------------------------------- what the visitor chose
const THEME = 'akeed-theme', LANG = 'akeed-lang';
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private window: the choice lasts for this page */ } };

/** Runs before the first paint, so that the page never flashes in the wrong colours. */
export const FIRST_SCRIPT = `(function(d){d.classList.add('js');if(/^\\/en(\\/|$)/.test(location.pathname)){d.lang='en';d.dir='ltr'}if(/[?&](sample=[1-3]|role=[sa])/.test(location.search))d.classList.add('has-step');try{var t=localStorage.getItem('${THEME}');if(t==='light'||t==='dark')d.dataset.theme=t}catch(e){}})(document.documentElement)`;
/** On the start page only: to the saved language, or to Arabic. */
export const LANG_SCRIPT = `(function(){var l;try{l=localStorage.getItem('${LANG}')}catch(e){}location.replace(l==='en'?'/en/':'/ar/')})()`;

type Theme = 'system' | 'light' | 'dark';
const listeners = new Set<() => void>();
const theme = {
  subscribe: (on: () => void) => { listeners.add(on); return () => { listeners.delete(on); }; },
  get: () => (document.documentElement.dataset.theme ?? 'system') as Theme,
  set: (t: Theme) => {
    if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    keep(THEME, t);
    listeners.forEach((on) => on());
  },
};
const DARK = '(prefers-color-scheme: dark)';
const watchDark = (on: () => void) => { const q = matchMedia(DARK), stop = theme.subscribe(on); q.addEventListener('change', on); return () => { stop(); q.removeEventListener('change', on); }; };
/** For what our colours do not reach, such as Google's button. */
export const useDark = () => useSyncExternalStore(watchDark, () => (theme.get() === 'system' ? matchMedia(DARK).matches : theme.get() === 'dark'), () => false);

export const keepLang = (lang: string) => keep(LANG, lang);
export function ThemeChoice() {
  const say = useSay(), now = useSyncExternalStore(theme.subscribe, theme.get, () => 'system');
  return <Choice kind="switch" label={say('Colours', 'الألوان')} value={now} onChange={(t) => theme.set(t as Theme)} options={[{ value: 'system', label: say('System', 'حسب الجهاز') }, { value: 'light', label: say('Light', 'فاتح') }, { value: 'dark', label: say('Dark', 'داكن') }]} />;
}

// ---------------------------------------------------------------- SiteFrame
export interface SiteFrameProps {
  /** The page without its language: "" for home, "try/" for Try it. */
  path?: string;
  className?: string;
  /** Stands on the pink block, together with the header. */
  field?: ReactNode;
  children?: ReactNode;
}
/** Header and footer of the public pages. */
export function SiteFrame({ path = '', className = '', field, children }: SiteFrameProps) {
  const say = useSay(), lang = useLang(), other = say('ar', 'en'), signedIn = useSession();
  const link = (to: string, en: string, ar: string, className?: string) => <a className={className} href={`/${lang}/${to}`}>{say(en, ar)}</a>;
  const head = (
    <header className="ak-site-head">
      <a href={`/${lang}/`} aria-label={say('Akeed, home page', 'أكيد، الصفحة الرئيسية')}><Logo height={36} /></a>
      <nav className="label" aria-label={say('Main', 'التنقّل الرئيسي')}>
        {link('try/', 'Try it', 'جرّبه', 'ak-hide-phone')}
        {link('accuracy/', 'Accuracy', 'الدقّة', 'ak-hide-phone')}
        <a href={`/${other}/${path}`} lang={other} dir={say('rtl', 'ltr')} onClick={() => keepLang(other)}>{say('العربية', 'English')}</a>
        {signedIn ? link('app/', 'Open Akeed', 'افتح أكيد') : link('sign-in/', 'Sign in', 'الدخول')}
      </nav>
    </header>
  );
  return (
    <div className={`ak-site ${className}`}>
      {field ? <div className="ak-site-field">{head}</div> : head}
      <main>{field && <div className="ak-site-field">{field}</div>}{children}</main>
      <footer className="ak-site-foot ak-stage">
        <div className="ak-logo-box"><Logo kind="stretch" /></div>
        <div className="ak-site-foot-row">
          <nav className="label" aria-label={say('More pages', 'صفحات أخرى')}>{link('try/', 'Try it', 'جرّبه')}{link('accuracy/', 'Accuracy', 'الدقّة')}{link('privacy/', 'Privacy', 'الخصوصية')}{link('terms/', 'Terms', 'الشروط')}</nav>
          <div className="ak-js"><ThemeChoice /></div>
        </div>
        <p className="small ak-site-foot-law">{say('All shops and invoices shown here are invented. If you sign in with Google, Akeed uses your name and email only for your account.', 'كل المحلات والفواتير المعروضة هنا من ابتكارنا. إذا دخلت بحساب Google، يستخدم أكيد اسمك وبريدك لحسابك فقط.')}</p>
      </footer>
    </div>
  );
}
