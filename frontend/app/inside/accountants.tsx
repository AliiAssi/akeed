import { useEffect, useState, type ReactNode } from 'react';
import { addAccountant, listAccountants, removeAccountant, type ApiError, type User } from '../api';
import { wrongParts } from '../account/check';
import { Button, Field, Line, Notice } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { AppFrame, RecordList } from '../ui/frames';
import { Share, Sure } from './parts';
import { useGo, useShop } from './shop';

type Told = { kind: 'added' | 'unknown' | 'failed'; name?: string };

/** The shop decides who else sees its invoices. */
export default function Accountants() {
  const say = useSay(), lang = useLang(), go = useGo(), { shop } = useShop(), id = shop?.id;
  const [people, setPeople] = useState<User[]>(), [problem, setProblem] = useState(false), [email, setEmail] = useState(''), [wrong, setWrong] = useState(false), [told, tell] = useState<Told>(), [busy, setBusy] = useState(false), [leaving, setLeaving] = useState<User>();
  const load = () => { setProblem(false); if (id) listAccountants(id).then(setPeople, () => setProblem(true)); };
  useEffect(() => { scrollTo({ top: 0, behavior: 'instant' }); }, []);
  useEffect(load, [id]);

  const add = async () => {
    const bad = wrongParts(['email'], { email }, false).length > 0;
    setWrong(bad); tell(undefined);
    if (bad || busy) return;
    setBusy(true);
    try {
      const added = await addAccountant(id!, email.trim());
      setPeople((list = []) => [...list.filter((p) => p.id !== added.id), added]);
      setEmail('');
      tell({ kind: 'added', name: added.name });
    } catch (e) { tell({ kind: (e as ApiError).code === 'not_found' ? 'unknown' : 'failed' }); } finally { setBusy(false); }
  };
  const remove = async ({ id: person }: User) => {
    setBusy(true); tell(undefined);
    try {
      await removeAccountant(id!, person);
      setPeople((list) => list?.filter((p) => p.id !== person));
    } catch (e) { if ((e as ApiError).code === 'not_found') load(); else tell({ kind: 'failed' }); } finally { setBusy(false); setLeaving(undefined); }
  };
  const link = `${location.origin}/${lang}/sign-up/?role=accountant`;
  return (
    <AppFrame className="s-home" title={shop?.name ?? ''} back={() => go('settings/')}>
      <section className="s-month ak-site-field">
        <h1 className="q-title">{say('Who sees your invoices', 'من يرى فواتيرك')}</h1>
        {people && <p className="lead">{people.length ? <You and={people.map((p) => p.name)} /> : say('Only you.', 'أنت فقط.')}</p>}
        <div className="s-sums"><Line state={people ? 'sure' : 'ready'} height={26} weight={6} /></div>
        <p className="body">{say('An accountant sees all your invoices, and can edit and approve them.', 'المحاسب يرى كل فواتيرك، ويمكنه تعديلها وتسجيلها.')}</p>
      </section>
      <div className="s-sheet">
        {problem ? <Notice tone="problem" title={say('Your accountants did not load', 'لم يُحمّل المحاسبون')} action={{ label: say('Try again', 'إعادة المحاولة'), onClick: load }}>{say('Check the internet and try again.', 'تحقّق من الإنترنت وحاول من جديد.')}</Notice>
          : !people ? <RecordList kind="people" rows={[]} label={say('Loading', 'جارٍ التحميل')} loading />
          : <>
            {people.length > 0 && <RecordList kind="people" label={say('Your accountants', 'محاسبوك')} rows={people.map((p) => ({ id: String(p.id), name: p.name, email: p.email }))} onRemove={(key) => setLeaving(people.find((p) => String(p.id) === key))} />}
            <form className="s-invite" noValidate onSubmit={(e) => { e.preventDefault(); void add(); }}>
              <Field label={say('Your accountant’s email', 'بريد المحاسب الإلكتروني')} type="email" name="email" autoComplete="off" value={email} onChange={setEmail} error={wrong ? say('Please write the whole address, like rima@example.com', 'اكتب العنوان كاملاً، مثل rima@example.com') : undefined} />
              <Button kind="primary" type="submit" busy={busy}>{say('Add', 'إضافة')}</Button>
            </form>
            {told?.kind === 'added' && <Notice tone="good" title={say(`${told.name} can now see your invoices.`, `يمكن لـ${told.name} الآن رؤية فواتيرك.`)} />}
            {told?.kind === 'failed' && <Notice tone="problem" title={say('That did not work', 'لم ينجح ذلك')}>{say('Check the internet and try again.', 'تحقّق من الإنترنت وحاول من جديد.')}</Notice>}
            {told?.kind === 'unknown' && (
              <div className="s-invite-link" role="status">
                <p className="label">{say('No accountant uses this email yet', 'لا يوجد محاسب بهذا البريد بعد')}</p>
                <p className="body">{say('Send them this link to make an account. Then add them here.', 'أرسل له هذا الرابط ليفتح حساباً، ثم أضفه هنا.')}</p>
                <p className="body"><bdi dir="ltr">{link}</bdi></p>
                <Share text={link} />
              </div>
            )}
          </>}
      </div>
      <Sure open={!!leaving} busy={busy} onClose={() => setLeaving(undefined)} onYes={() => { void remove(leaving!); }} title={say(`Remove ${leaving?.name}?`, `إزالة ${leaving?.name}؟`)} yes={say('Remove', 'إزالة')}>{say('This account will no longer see your invoices.', 'لن يتمكّن هذا الحساب من رؤية فواتيرك بعد الآن.')}</Sure>
    </AppFrame>
  );
}

/** "You, Rima and Sami." Each name keeps its own direction. */
export function You({ and }: { and: string[] }) {
  const say = useSay(), names = [say('You', 'أنت'), ...and];
  const parts = new Intl.ListFormat(say('en-GB', 'ar'), { type: 'conjunction' }).formatToParts(names);
  return <>{parts.map((p, i): ReactNode => (p.type === 'element' ? <bdi key={i}>{p.value}</bdi> : p.value))}.</>;
}
