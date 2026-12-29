import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError, signInWithGoogle, type Role, type SignedIn } from '../api';
import { enter, session } from '../session';
import { Button, Choice, Field, Line, Notice } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { Digit, READINGS } from '../ui/digit';
import { SiteFrame } from '../ui/site';
import './account.css';
import { refusedParts, wrongParts, type Part, type Values } from './check';
import { GoogleButton } from './google';

type Mood = 'empty' | 'full' | 'busy';
interface Newcomer { token: string; name: string }

export interface AccountPageProps {
  path: string;
  title: string;
  /** Above the form, such as "Shop, change". */
  above?: ReactNode;
  below?: ReactNode;
  parts: Part[];
  button: string;
  /** Known already when it is a sign-up. */
  role?: Role;
  send: (values: Required<Values>) => Promise<SignedIn>;
}
/** Sign in and sign up: Google's button, then the form. The big digit stands up once everything is filled in. */
export function AccountPage({ path, title, above, below, parts, button, role, send }: AccountPageProps) {
  const say = useSay(), lang = useLang(), go = useNavigate(), words = useProblemWords();
  const [google, setGoogle] = useState(true), [problem, setProblem] = useState(''), [newcomer, setNewcomer] = useState<Newcomer>(), [mood, setMood] = useState<Mood>('empty');
  const head = useRef<HTMLHeadingElement>(null), isNew = !!role;
  // a link to an invoice, opened before signing in, goes on to that invoice
  const to = (useLocation().state as { to?: string } | null)?.to ?? `/${lang}/app/`;
  useEffect(() => { if (session()) go(to, { replace: true }); }, []);

  const welcome = (answer: SignedIn) => { enter(answer); go(to, { replace: true, state: { password_removed: answer.password_removed } }); };
  const withGoogle = async (token: string) => {
    setProblem(''); setMood('busy');
    try { welcome(await signInWithGoogle(token, role === 'accountant' ? role : undefined)); } catch (e) {
      const { code, details } = e as ApiError;
      setMood('empty');
      if (code !== 'signup_needed') return setProblem(words(code, 'google'));
      setNewcomer({ token, name: (details as { name: string }).name });
      requestAnimationFrame(() => head.current?.focus());
    }
  };
  return (
    <SiteFrame path={path} className="a-site">
      <div className="a-page">
        <div className="a-side ak-site-field"><Digit chosen={mood === 'empty' ? undefined : READINGS[lang].values[0]} /><Line state={mood === 'busy' ? 'reading' : mood === 'full' ? 'sure' : 'doubt'} height={40} weight={7} /></div>
        <h1 ref={head} className="display a-title" tabIndex={-1}>{newcomer ? say(<>Hello <bdi>{newcomer.name}</bdi></>, <>أهلاً <bdi>{newcomer.name}</bdi></>) : title}</h1>
        <div className="a-form">
          {newcomer ? <LastQuestion newcomer={newcomer} known={role} onMood={setMood} onDone={welcome} onOld={() => { setNewcomer(undefined); setProblem(words('unauthorized', 'google')); }} /> : (
            <>
              {above}
              <p className="lead ak-nojs">{say('To open your account, turn on JavaScript in your browser.', 'لفتح حسابك، فعّل JavaScript في متصفّحك.')}</p>
              {problem && <Notice tone="problem" title={problem} />}
              {google && <div className="a-with ak-js"><GoogleButton onToken={withGoogle} onOff={() => setGoogle(false)} /><p className="a-or small ak-soft"><span>{say('or with your email', 'أو ببريدك الإلكتروني')}</span></p></div>}
              <AccountForm parts={parts} isNew={isNew} button={button} onMood={setMood} send={async (v) => welcome(await send(v as Required<Values>))} />
              {below}
            </>
          )}
        </div>
      </div>
    </SiteFrame>
  );
}

/** Google knows this person and we do not: a shop or an accountant? */
function LastQuestion({ newcomer, known, onMood, onDone, onOld }: { newcomer: Newcomer; known?: Role; onMood: (m: Mood) => void; onDone: (a: SignedIn) => void; onOld: () => void }) {
  const say = useSay(), [role, setRole] = useState(known);
  const send = async ({ shop_name }: Values) => {
    try { onDone(await signInWithGoogle(newcomer.token, role, shop_name)); } catch (e) {
      if ((e as ApiError).code !== 'unauthorized') throw e;
      onOld(); // Google's answer lives for one hour
    }
  };
  return (
    <>
      <p className="lead">{known ? say('One last question: what is your shop called?', 'سؤال أخير: ما اسم محلّك؟') : say('One last question: who are you?', 'سؤال أخير: من أنت؟')}</p>
      {!known && <Choice kind="halves" label={say('Who are you?', 'من أنت؟')} value={role} onChange={(r) => setRole(r as Role)} options={[{ value: 'shop', label: say('I have a shop', 'لديّ محل') }, { value: 'accountant', label: say('I am an accountant', 'أنا محاسب') }]} />}
      {role && <AccountForm key={role} parts={role === 'shop' ? ['shop_name'] : []} isNew button={say('Create account', 'إنشاء الحساب')} onMood={onMood} send={send} />}
    </>
  );
}

// ---------------------------------------------------------------- the form
interface AccountFormProps { parts: Part[]; isNew: boolean; button: string; onMood: (m: Mood) => void; send: (values: Values) => Promise<void> }
function AccountForm({ parts, isNew, button, onMood, send }: AccountFormProps) {
  const say = useSay(), lang = useLang(), words = useProblemWords(), form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>({}), [wrong, setWrong] = useState<Part[]>([]), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [tries, setTries] = useState(0);
  // what was typed before our scripts were there, or filled in by the browser, is in the form and not yet in our values
  const typed = () => Object.fromEntries([...new FormData(form.current!)].map(([k, v]) => [k, String(v)])) as Values;
  useLayoutEffect(() => setValues(typed()), []);
  useEffect(() => { if (tries) form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus(); }, [tries]);
  const full = !wrongParts(parts, values, isNew).length;
  useEffect(() => onMood(busy ? 'busy' : full && !problem ? 'full' : 'empty'), [busy, full, problem]);

  const about: Record<Part, { label: string; error: string; type: 'text' | 'email' | 'password'; auto: string; hint?: string }> = {
    shop_name: { label: say('Shop name', 'اسم المحل'), error: say('Write the name of your shop.', 'اكتب اسم محلّك.'), type: 'text', auto: 'organization' },
    name: { label: say('Your name', 'اسمك'), error: say('Write your name.', 'اكتب اسمك.'), type: 'text', auto: 'name' },
    email: { label: say('Email', 'البريد الإلكتروني'), error: say('Write your whole email address.', 'اكتب بريدك الإلكتروني كاملاً.'), type: 'email', auto: 'username' },
    password: isNew
      ? { label: say('Password', 'كلمة السر'), error: say('At least 8 characters.', '8 أحرف على الأقل.'), type: 'password', auto: 'new-password', hint: say('8 characters or more', '8 أحرف أو أكثر') }
      : { label: say('Password', 'كلمة السر'), error: say('Write your password.', 'اكتب كلمة السر.'), type: 'password', auto: 'current-password' },
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const now = typed(), bad = wrongParts(parts, now, isNew);
    setValues(now); setWrong(bad); setProblem(''); setTries((n) => n + 1);
    if (bad.length) return;
    setBusy(true);
    try { await send(now); } catch (e) {
      const { code, details } = e instanceof ApiError ? e : new ApiError('internal_error'), refused = refusedParts(details);
      setBusy(false); setWrong(refused); setTries((n) => n + 1);
      if (!refused.length) setProblem(words(code, isNew ? 'new' : 'password'));
    }
  };
  return (
    // method="dialog": before our scripts are there, the browser sends nothing. With "get" the password would be in the address
    <form ref={form} className="a-fields ak-js" method="dialog" onSubmit={submit} noValidate>
      {parts.map((p) => <Field key={p} name={p} label={about[p].label} type={about[p].type} autoComplete={about[p].auto} hint={about[p].hint} error={wrong.includes(p) ? about[p].error : undefined} value={values[p] ?? ''} onChange={(v) => { setValues((all) => ({ ...all, [p]: v })); setWrong((w) => w.filter((x) => x !== p)); setProblem(''); }} />)}
      {problem && <Notice tone="problem" title={problem} />}
      <Button type="submit" kind="primary" busy={busy}>{button}</Button>
      {isNew && <p className="small">{say('With an account you accept the', 'بإنشاء الحساب تقبل')} <a href={`/${lang}/terms/`}>{say('terms of use', 'شروط الاستخدام')}</a>. <a href={`/${lang}/privacy/`}>{say('What we do with your data', 'ماذا نفعل ببياناتك')}</a></p>}
    </form>
  );
}

/** Our own words for the answers of the API. */
function useProblemWords() {
  const say = useSay();
  return (code: string, from: 'password' | 'google' | 'new') => {
    if (code === 'unauthorized') return from === 'google' ? say('Google’s answer is no longer valid. Press the button again.', 'انتهت صلاحية رد Google. اضغط الزر من جديد.') : say('The email or the password is not right.', 'البريد أو كلمة السر غير صحيح.');
    if (code === 'conflict') return from === 'google' ? say('This email belongs to another Google account, or the account was made a moment ago. Try again.', 'هذا البريد مرتبط بحساب Google آخر، أو أُنشئ الحساب قبل لحظات. حاول من جديد.') : say('This email already has an account. Sign in instead.', 'لهذا البريد حساب من قبل. سجّل الدخول.');
    if (code === 'too_many_attempts') return say('Too many tries. Wait 15 minutes, or continue with Google.', 'محاولات كثيرة. انتظر 15 دقيقة، أو تابع باستخدام Google.');
    if (code === 'google_unavailable') return say('Google does not answer right now. Use your email and password.', 'لا يستجيب Google الآن. استخدم بريدك وكلمة السر.');
    if (code === 'no_connection' || code === 'too_long') return say('Akeed did not answer. Check your internet and try again.', 'لم يُجب أكيد. تحقّق من الإنترنت وحاول من جديد.');
    return say('Something went wrong on our side. Please try again.', 'حدث خطأ من جهتنا. حاول من جديد من فضلك.');
  };
}
