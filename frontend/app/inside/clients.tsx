import { useEffect, useState } from 'react';
import { listShops, type ApiError } from '../api';
import { EmptyState, Line } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { AppFrame, monthName, MonthPicker, RecordList } from '../ui/frames';
import { isOff, MeButton, PasswordRemoved, Share, Unreachable } from './parts';
import { lastMonths, useGo, useInside, useSeen } from './shop';

/** The first page of an accountant: which client needs me this month? */
export default function Clients() {
  const say = useSay(), lang = useLang(), go = useGo(), { user, month, setMonth, clients, setClients } = useInside(), [problem, setProblem] = useState<string>();
  const load = () => listShops(month).then((list) => { setClients((all) => ({ ...all, [month]: list })); setProblem(undefined); }, (e: ApiError) => setProblem(e.code));
  useEffect(() => { void load(); }, [month]);
  useSeen(true, load);

  const list = clients[month], all = (key: 'received' | 'approved' | 'needs_check') => (list ?? []).reduce((n, c) => n + c[key], 0);
  const received = all('received'), open = received - all('approved'), name = monthName(month, lang, false);
  const waiting = (list ?? []).filter((c) => c.received > c.approved).length;
  const rows = (list ?? []).map((c) => ({ id: String(c.id), name: c.name, approved: c.approved, total: c.received, check: c.needs_check })).sort((a, b) => b.total - b.approved - (a.total - a.approved) || a.name.localeCompare(b.name, lang));
  return (
    <AppFrame kind="desk" className="s-home" title={user.name} offline={isOff(problem) && !!list} actions={<MeButton />}>
      <section className="s-month ak-site-field" aria-label={say('The month', 'الشهر')}>
        <MonthPicker month={month} months={lastMonths(month)} onChange={setMonth} />
        <h1 className="q-title" aria-live="polite">{!list ? <Line state="ready" height={60} weight={9} length={220} />
          : !list.length ? say('Your account is ready.', 'حسابك جاهز.')
          : !received ? say(`Nothing received in ${name}.`, `لم تصل فواتير في ${name}.`)
          : !open ? say(`${name} is complete.`, `اكتمل شهر ${name}.`)
          : <>{plural(lang, open, { en: ['One invoice is open,', '# invoices are open,'], ar: { one: 'فاتورة واحدة مفتوحة،', two: 'فاتورتان مفتوحتان،', few: '# فواتير مفتوحة،', other: '# فاتورة مفتوحة،' } })} {plural(lang, waiting, { en: ['in one shop.', 'in # shops.'], ar: { one: 'في محل واحد.', two: 'في محلّين.', few: 'في # محلات.', other: 'في # محلاً.' } })}</>}</h1>
        {list && <div className="s-sums"><Line state={all('needs_check') ? 'doubt' : open || !received ? 'ready' : 'sure'} height={26} weight={6} /></div>}
      </section>
      <div className="s-sheet">
        <PasswordRemoved />
        {list?.length ? <RecordList kind="clients" label={say('Your clients', 'زبائنك')} rows={rows} onOpen={(id) => go(`shops/${id}/`)} />
          : list ? (
            <EmptyState title={say('No shop has added you yet', 'لم يضفك أي محل بعد')} action={<Share text={user.email} />}>
              <p>{say('Give your clients this email. They write it under “Who sees your invoices”.', 'أعطِ زبائنك هذا البريد. يكتبونه في صفحة «من يرى فواتيرك».')}</p>
              <p className="s-email"><bdi dir="ltr" className="heading">{user.email}</bdi></p>
            </EmptyState>
          )
          : problem ? <Unreachable problem={problem} onAgain={() => void load()} />
          : <RecordList kind="clients" rows={[]} label={say('Loading', 'جارٍ التحميل')} loading />}
      </div>
    </AppFrame>
  );
}
