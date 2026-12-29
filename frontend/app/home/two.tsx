import { lazy, Suspense, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Choice, Money, StatusChip } from '../ui/base';
import { useLang, useMotion, useSay } from '../ui/core';
import { useFlip } from '../ui/flip';
import { RecordList } from '../ui/frames';
import { PhotoView } from '../ui/invoice';
import { PHOTO, SAMPLES } from './samples';

const FocusLens = lazy(() => import('../ui/lens'));
const { photo, invoice } = SAMPLES[0], MOUSE = '(hover: hover) and (min-width: 1024px)';
type Role = 'shop' | 'accountant';

/** 5. The same invoice on the phone of the shop and on the desk of the accountant. */
export function TwoPeople() {
  const say = useSay(), lang = useLang(), box = useRef<HTMLDivElement>(null);
  const [role, setRole] = useFlip<Role>('shop', box, { duration: 0.7, stagger: 0.03 }), [approved, setApproved] = useState(false);
  const shop = role === 'shop';
  const points = shop
    ? [say('Works in your phone’s browser, nothing to install.', 'يعمل في متصفّح هاتفك، بلا تنزيل تطبيق.'),
      <>{say('Only you and the accountant you choose see your invoices. ', 'لا يرى فواتيرك إلا أنت والمحاسب الذي تختاره. ')}<a href={`/${lang}/privacy/`}>{say('Privacy', 'الخصوصية')}</a></>,
      say('A clear invoice needs one look and one tap.', 'الفاتورة الواضحة تحتاج إلى نظرة واحدة ونقرة واحدة.')]
    : [say('All your clients on one screen.', 'كل زبائنك على شاشة واحدة.'), say('The photo beside the numbers, with a magnifier. Try it on the photo.', 'الصورة إلى جانب الأرقام، مع عدسة مكبّرة. جرّبها على الصورة.'), say('The month as an Excel file.', 'الشهر كلّه في ملف Excel.')];
  return (
    <section className="h-two" aria-labelledby="two">
      <div className="h-two-head">
        <h2 id="two" className="title">{say('Two people, one invoice', 'فاتورة واحدة، وشخصان')}</h2>
        <div className="ak-js"><Choice label={say('Who are you?', 'من أنت؟')} value={role} onChange={(r) => setRole(r as Role)} options={[{ value: 'shop', label: say('I have a shop', 'لديّ محل') }, { value: 'accountant', label: say('I am an accountant', 'أنا محاسب') }]} /></div>
      </div>
      <div ref={box} className={`h-two-in is-${role}`}>
        <div className="h-bench">
          <div className="h-bench-back" data-flip-id="back" />
          {!shop && <div className="h-bench-clients" inert><p className="label">{say('December 2026', 'كانون الأول 2026')}</p><RecordList kind="clients" label={say('Clients', 'الزبائن')} rows={[{ id: 'a', name: 'دكان أبو سامر', approved: approved ? 14 : 13, total: 14 }, { id: 'b', name: 'مطعم الزاوية', approved: 8, total: 11 }, { id: 'c', name: 'Corner Gifts', approved: 6, total: 6 }]} /></div>}
          <div className="h-bench-photo" data-flip-id="photo"><Photo lens={!shop} /></div>
          <div className="h-bench-sum" data-flip-id="sum"><Money value={invoice.total} size="xl" /><p className="heading"><bdi>{invoice.supplier}</bdi></p></div>
          <ul className="h-bench-lines" data-flip-id="lines">{invoice.lines.map((l) => <li key={l.name}><bdi className="body">{l.name}</bdi><Money value={l.total} bare /></li>)}</ul>
          <div className="h-bench-act" data-flip-id="act">
            <StatusChip status={approved ? 'approved' : 'ready'} />
            {shop && (approved ? <Button kind="quiet" size="control" onClick={() => setApproved(false)}>{say('Undo', 'تراجع')}</Button> : <Button kind="primary" onClick={() => setApproved(true)}>{say('Approve invoice', 'تسجيل الفاتورة')}</Button>)}
          </div>
        </div>
        <div className="h-two-words">
          <ul>{points.map((p, i) => <li key={role + i} className="lead">{p}</li>)}</ul>
          <Button kind="secondary" href={`/${lang}/sign-up/?role=${role}`}>{shop ? say('Create a shop account', 'إنشاء حساب لمحل') : say('Create an accountant account', 'إنشاء حساب لمحاسب')}</Button>
        </div>
      </div>
    </section>
  );
}

const watchMouse = (on: () => void) => { const q = matchMedia(MOUSE); q.addEventListener('change', on); return () => q.removeEventListener('change', on); };
/** With a mouse the accountant gets the magnifier, on a phone the buttons that make it larger. */
function Photo({ lens }: { lens: boolean }) {
  const say = useSay(), m = useMotion(), mouse = useSyncExternalStore(watchMouse, () => matchMedia(MOUSE).matches, () => false);
  const alt = say('The paper invoice, in Arabic', 'صورة الفاتورة الورقية');
  if (!lens) return <img src={photo} alt={alt} {...PHOTO} loading="lazy" />;
  const plain = <PhotoView src={photo} alt={alt} {...PHOTO} kind="stage" />;
  return m && mouse ? <Suspense fallback={<img src={photo} alt={alt} {...PHOTO} />}><FocusLens src={photo} alt={alt} aspectRatio="960 / 1240" radius={6} width={420} /></Suspense> : plain;
}
