import { useEffect, useState } from 'react';
import { listAccountants } from '../api';
import { CONTACT } from '../contact';
import { leave } from '../session';
import { Button, Line } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { AppFrame } from '../ui/frames';
import { keepLang, ThemeChoice } from '../ui/site';
import { You } from './accountants';
import { useGo, useInside, useShop } from './shop';
import { useUploads } from './uploads';

/** The same page for a shop and an accountant. Only a shop has somebody who sees its invoices. */
export default function Settings() {
  const say = useSay(), lang = useLang(), go = useGo(), { user, uploads } = useInside();
  const waiting = useUploads(uploads).list.filter((u) => u.state === 'waiting' || u.state === 'sending').length;
  useEffect(() => { scrollTo({ top: 0, behavior: 'instant' }); }, []);
  const language = (l: string, name: string) => <a className={`ak-choice-one label ${l === lang ? 'is-on' : ''}`} href={`/${l}/app/settings/`} lang={l} aria-current={l === lang || undefined} onClick={() => keepLang(l)}>{name}</a>;
  return (
    <AppFrame className="s-home" title={user.name} back={() => go('/')}>
      <section className="s-month ak-site-field">
        <h1 className="q-title">{say('Settings', 'الإعدادات')}</h1>
        <p className="body s-anywhere"><bdi dir="ltr">{user.email}</bdi></p>
        <div className="s-sums"><Line state="sure" height={26} weight={6} /></div>
      </section>
      <div className="s-sheet">
        <div className="s-sets">
          <section><h2 className="heading">{say('Language', 'اللغة')}</h2><nav className="ak-choice ak-choice--switch" aria-label={say('Language', 'اللغة')}>{language('ar', 'العربية')}{language('en', 'English')}</nav></section>
          <section><h2 className="heading">{say('Colours', 'الألوان')}</h2><ThemeChoice /></section>
          {user.role === 'shop' && <Seen />}
          <section>
            <h2 className="heading">{say('Your account', 'حسابك')}</h2>
            <Button onClick={() => leave()}>{say('Sign out', 'تسجيل الخروج')}</Button>
            {waiting > 0 && <p className="body">{plural(lang, waiting, {
              en: ['# photo is not sent yet. It stays on this device until you sign in again.', '# photos are not sent yet. They stay on this device until you sign in again.'],
              ar: { one: 'صورة واحدة لم تُرسل بعد. تبقى على هذا الجهاز حتى تدخل من جديد.', two: 'صورتان لم تُرسلا بعد. تبقيان على هذا الجهاز حتى تدخل من جديد.', few: '# صور لم تُرسل بعد. تبقى على هذا الجهاز حتى تدخل من جديد.', other: '# صورة لم تُرسل بعد. تبقى على هذا الجهاز حتى تدخل من جديد.' },
            })}</p>}
            {CONTACT && <p className="body s-anywhere">{say('To change your name or delete your account, write to', 'لتغيير اسمك أو حذف حسابك، راسلنا على')} <a href={`mailto:${CONTACT}`} dir="ltr">{CONTACT}</a></p>}
          </section>
        </div>
        <nav className="s-papers label" aria-label={say('About Akeed', 'عن أكيد')}><a href={`/${lang}/privacy/`}>{say('Privacy', 'الخصوصية')}</a><a href={`/${lang}/terms/`}>{say('Terms', 'الشروط')}</a></nav>
      </div>
    </AppFrame>
  );
}

function Seen() {
  const say = useSay(), go = useGo(), { shop } = useShop(), id = shop?.id, [names, setNames] = useState<string[]>();
  // without internet the button is enough
  useEffect(() => { if (id) listAccountants(id).then((all) => setNames(all.map((p) => p.name)), () => { /* no names */ }); }, [id]);
  return (
    <section>
      <h2 className="heading">{say('Who sees your invoices', 'من يرى فواتيرك')}</h2>
      <Button icon="people" onClick={() => go('accountants/')}>{say('Add or remove', 'إضافة أو إزالة')}</Button>
      <p className="body s-anywhere">{names && (names.length ? <You and={names} /> : say('Only you.', 'أنت فقط.'))}&nbsp;</p>
    </section>
  );
}
