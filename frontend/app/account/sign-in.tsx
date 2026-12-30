import { Link, useLocation } from 'react-router';
import { signIn } from '../api';
import { CONTACT } from '../contact';
import { publicMeta } from '../meta';
import { Notice } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { AccountPage } from './account';

export const meta = publicMeta('sign-in/',
  ['Sign in to Akeed', 'Sign in to Akeed with Google, or with your email and password.'],
  ['الدخول إلى أكيد', 'ادخل إلى أكيد بحساب Google، أو ببريدك الإلكتروني وكلمة السر.']);

export default function SignIn() {
  const say = useSay(), lang = useLang(), from = useLocation().state as { ended?: boolean } | null;
  return (
    <AccountPage
      path="sign-in/" title={say('Sign in', 'تسجيل الدخول')} button={say('Sign in', 'دخول')} parts={['email', 'password']}
      send={({ email, password }) => signIn(email, password)}
      above={from?.ended && <Notice title={say('Your sign-in has ended. Sign in again to go on.', 'انتهت جلستك. سجّل الدخول من جديد للمتابعة.')} />}
      below={
        <div className="a-below">
          <details className="a-forgot">
            <summary className="label">{say('Forgot your password?', 'نسيت كلمة السر؟')}</summary>
            <p className="body">{say('If your email is a Google account, press “Continue with Google”. It opens the same account. Your old password then stops working, and you add your accountants again. ', 'إذا كان بريدك حساب Google، اضغط «المتابعة باستخدام Google». سيفتح حسابك نفسه. عندها تتوقّف كلمة السر القديمة، وتضيف محاسبيك من جديد. ')}
              {CONTACT ? <>{say('For other emails, write to us from that address:', 'أما لغيره من العناوين، فراسلنا من ذلك البريد:')} <a href={`mailto:${CONTACT}`} dir="ltr">{CONTACT}</a></>
                : say('For other emails, we cannot send a new password yet.', 'أما لغيره من العناوين، فلا يمكننا إرسال كلمة سر جديدة بعد.')}</p>
          </details>
          <p className="body">{say('New here?', 'جديد هنا؟')} <Link className="label" to={`/${lang}/sign-up/`}>{say('Create an account', 'أنشئ حساباً')}</Link></p>
        </div>
      }
    />
  );
}
