import { useLocation } from 'react-router';
import { leave, useSession } from '../session';
import { Button, Dialog, Notice } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { AppFrame, RecordList } from '../ui/frames';
import { keepLang, ThemeChoice } from '../ui/site';
import { useShop } from './shop';
import { useUploads } from './uploads';

// Small parts that several pages use after signing in.

export function Loading({ title }: { title: string }) {
  const say = useSay();
  return <AppFrame title={title}><RecordList kind="days" rows={[]} label={say('Loading', 'جارٍ التحميل')} loading /></AppFrame>;
}

/** Language, colours, signing out. */
export function Me({ open, onClose }: { open: boolean; onClose: () => void }) {
  const say = useSay(), lang = useLang(), other = say('ar', 'en'), { user, uploads } = useShop(), { pathname } = useLocation();
  const waiting = useUploads(uploads).list.filter((u) => u.state === 'waiting' || u.state === 'sending').length;
  return (
    <Dialog title={user.name} open={open} onClose={onClose} actions={<Button onClick={() => leave()}>{say('Sign out', 'تسجيل الخروج')}</Button>}>
      <div className="s-me">
        <p className="body"><bdi dir="ltr">{user.email}</bdi></p>
        <a className="label" href={pathname.replace(/^\/../, `/${other}`)} lang={other} dir={say('rtl', 'ltr')} onClick={() => keepLang(other)}>{say('العربية', 'English')}</a>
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
  const say = useSay(), from = useLocation().state as { password_removed?: boolean } | null, shop = useSession()?.user.role === 'shop';
  if (!from?.password_removed) return null;
  return <Notice title={say('You now sign in with Google', 'أصبح دخولك عبر Google')}>{shop ? say('The old password is gone, and your accountants were removed: add them again.', 'أُلغيت كلمة السر القديمة وأُزيل المحاسبون: أضفهم من جديد.') : say('The old password is gone.', 'أُلغيت كلمة السر القديمة.')}</Notice>;
}
