import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Line as Row } from '@akeed/shared/invoice';
import { TOTALS } from '@akeed/shared/rules';
import { Button, Line, Money } from '../ui/base';
import { arabicDigits, formatNumber, isNumber, longDate, plural, shortDate, useLang, useSay, useStill } from '../ui/core';
import { choose, confirm, fitting, lineFits, lineMakes, lineOf, linesMake, lostThousands, nextQuestion, questionsLeft, save, totalsFit, totalsMake, withValue, type Question as Q, type Values, type Work } from './ask';
import { PhotoView } from '../ui/invoice';
import { currencyName, PartForm } from './form';

/** The photo, and the work beside it. No photo any more: it says so. */
export function Beside({ photo, entry, side, children }: { photo: { url: string; width: number; height: number } | 'loading' | 'deleted' | 'problem'; entry?: boolean; side?: Ref<HTMLDivElement>; children: ReactNode }) {
  const say = useSay(), { url, ...size } = typeof photo === 'string' ? { url: undefined, width: 1, height: 1 } : photo;
  return (
    <div className="w">
      <div className="w-photo ak-stage"><PhotoView src={url} state={typeof photo === 'string' ? photo : 'shown'} alt={say('The invoice', 'الفاتورة')} width={size.width} height={size.height} kind="stage" /></div>
      <div ref={side} className={`w-side ${entry ? 'is-entry ak-site-field' : ''}`}><div className="w-side-in">{children}</div></div>
    </div>
  );
}

export function QuestionsLeft({ work }: { work: Work }) {
  return <p className="label ak-doubt-text">{plural(useLang(), questionsLeft(work), { en: ['One question', '# questions left'], ar: { one: 'سؤال واحد', two: 'بقي سؤالان', few: 'بقيت # أسئلة', other: 'بقي # سؤالاً' } })}</p>;
}

export interface QuestionProps {
  work: Work;
  onWork: (next: Work) => void;
  /** Saves the answer, and gives the invoice as it is then. If it fails, the question stays. */
  send?: (next: Work) => Promise<Work>;
  /** The question can wait. */
  onLater?: () => void;
  /** On the desk of an accountant, under the numbers. */
  small?: boolean;
}
/** One question at a time. Give it a new `key` for each, so that nothing of the last one stays. */
export function Question({ work, onWork, send, onLater, small }: QuestionProps) {
  const say = useSay(), still = useStill(), q = nextQuestion(work)!, { part, kind } = q, { values } = work.state;
  const [typing, type] = useState(kind === 'type'), [near, setNear] = useState<string>(), [pick, setPick] = useState<string>(), [solved, setSolved] = useState(false), busy = useRef(false), box = useRef<HTMLElement>(null), was = useRef(typing);
  // The buttons and the fields take each other's place: the keyboard goes along
  useEffect(() => { if (was.current !== typing) box.current!.querySelector<HTMLElement>(typing ? 'input' : 'h1')?.focus({ preventScroll: !typing }); was.current = typing; }, [typing]);
  // The wave is pulled straight, and then the next question comes. It stays a wave if the numbers still do not fit
  const go = async (next: Work) => {
    if (busy.current) return;
    busy.current = true;
    const answered = !next.state.flags.some((f) => f.part === part);
    setSolved(answered);
    const saved = send ? send(next).catch(() => null) : next;
    if (answered) await new Promise((r) => setTimeout(r, still ? 250 : 850));
    const now = await saved;
    if (now) return onWork(now);
    busy.current = false;
    setSolved(false);
    setPick(undefined);
  };
  const later = onLater && <Button kind="quiet" onClick={onLater}>{say('Later', 'لاحقاً')}</Button>;
  const seen = pick ?? near, shown = q.key && seen ? withValue(values, part, q.key, seen) : values;
  const lira = part === 'total_lbp' && kind === 'fits' ? lostThousands(values) : null;
  const title = <h1 className="q-title" tabIndex={-1}>{typing && kind !== 'type' ? say('What does the paper say?', 'ما المكتوب على الورقة؟') : <Title q={q} values={values} />}</h1>;
  return (
    <section ref={box} className="q">
      <Line state={solved ? 'sure' : 'doubt'} height={small ? 24 : 44} weight={small ? 5 : 7} />
      {title}
      {typing ? <><PartForm parts={part === 'line list' ? ['line list', 'totals'] : [part]} values={values} onSave={(v, sure) => go(save(work, v, sure))} onBack={kind === 'type' ? undefined : () => type(false)} />{later && <div className="ak-row">{later}</div>}</>
        : <>
          <Shown q={q} values={shown} asks={seen ? undefined : q.key} fits={fitting(q, values)} seen={q.values?.length} />
          {kind === 'choose' ? <Readings q={q} values={values} pick={pick} onNear={setNear} onPick={(v) => { setPick(v); go(choose(work, part, q.key!, v)); }} /> : null}
          <div className="ak-row q-go">
            {lira && <Button kind="primary" onClick={() => go(choose(work, part, part, lira))}><Money value={lira} currency="LBP" /></Button>}
            {kind !== 'choose' && <Button kind={lira ? 'secondary' : 'primary'} onClick={() => go(confirm(work, part))}>{kind === 'right' ? say('Yes, that is right', 'نعم، هذا صحيح') : say('The paper says so', 'هذا هو المكتوب')}</Button>}
            <Button kind={kind === 'choose' || lira ? 'quiet' : 'secondary'} onClick={() => type(true)}>{kind === 'choose' ? say('Something else', 'شيء آخر') : part === 'line list' ? say('Change or add lines', 'تعديل الأسطر أو إضافتها') : say('Change it', 'تعديل')}</Button>
            {later}
          </div>
        </>}
    </section>
  );
}

const itemName = (values: Values, part: string, say: ReturnType<typeof useSay>) => values.lines[lineOf(part)]?.description ?? say(`line ${lineOf(part) + 1}`, `السطر ${lineOf(part) + 1}`);

function Title({ q: { part, kind, key }, values }: { q: Q; values: Values }) {
  const say = useSay(), lang = useLang(), n = values.lines.length;
  const item = <>{say('“', '«')}<bdi>{itemName(values, part, say)}</bdi>{say('”', '»')}</>;
  if (lineOf(part) >= 0) {
    if (kind === 'fits') return say('These numbers do not fit', 'هذه الأرقام لا تتطابق');
    if (kind === 'right') return say('Is this line right?', 'هل هذا السطر صحيح؟');
    if (kind === 'type') return say('We could not read all of this line', 'لم نتمكّن من قراءة هذا السطر كاملاً');
    return ({
      quantity: <>{say('How many of ', 'كم العدد في سطر ')}{item}{say('?', '؟')}</>, unit_price: <>{say('What does one of ', 'ما سعر الوحدة في سطر ')}{item}{say(' cost?', '؟')}</>,
      discount: <>{say('What is the discount on ', 'كم الحسم في سطر ')}{item}{say('?', '؟')}</>, line_total: <>{say('What is the total for ', 'ما المجموع في سطر ')}{item}{say('?', '؟')}</>,
    } as Record<string, ReactNode>)[key!];
  }
  if (part === 'line list') {
    if (!n) return say('We found no lines. Is there only a total on the paper?', 'لم نجد أي سطر. هل على الورقة مجموع فقط؟');
    if (kind === 'fits') return say('Is a line missing?', 'هل ينقص سطر؟');
    return plural(lang, n, { en: ['We found one line. Is that all?', 'We found # lines. Is that all?'], ar: { one: 'وجدنا سطراً واحداً. هل هذا كل شيء؟', two: 'وجدنا سطرين. هل هذا كل شيء؟', few: 'وجدنا # أسطر. هل هذا كل شيء؟', other: 'وجدنا # سطراً. هل هذا كل شيء؟' } });
  }
  if (part === 'totals') {
    if (kind === 'fits') return say('The amounts do not add up', 'المبالغ لا تتطابق');
    if (kind === 'right') return say('Are these amounts right?', 'هل هذه المبالغ صحيحة؟');
    if (kind === 'type') return say('Which amounts are on the paper?', 'ما المبالغ المكتوبة؟');
    return ({
      subtotal: say('What is the subtotal?', 'ما المجموع قبل الضريبة؟'), tax: say('How much is the VAT?', 'كم الضريبة؟'), shipping: say('How much is the shipping?', 'كم كلفة النقل؟'),
      rounding: say('How much is the rounding?', 'كم التدوير؟'), total: say('What is the total?', 'ما المجموع العام؟'),
    } as Record<string, string>)[key!];
  }
  if (part === 'supplier') return kind === 'type' ? say('We could not read the supplier’s name', 'لم نتمكّن من قراءة اسم المورّد') : say('Who is the supplier?', 'من هو المورّد؟');
  if (part === 'invoice_number') return say('What is the invoice number?', 'ما رقم الفاتورة؟');
  if (part === 'date') return say('What is the date on the invoice?', 'ما التاريخ المكتوب على الفاتورة؟');
  if (part === 'currency') return say('In which currency is it?', 'بأي عملة هذه الفاتورة؟');
  return kind === 'type' ? say('What is the total in lira?', 'ما المجموع بالليرة؟') : say('Is this the total in lira?', 'هل هذا هو المجموع بالليرة؟');
}

/** The numbers in question, as on the paper. `asks`: the one that is not known yet. */
function Shown({ q: { part, kind }, values, asks, fits, seen }: { q: Q; values: Values; asks?: string; fits?: string; seen?: number }) {
  const say = useSay(), row = values.lines[lineOf(part)], places = values.currency === 'LBP' ? 0 : 2;
  const open = asks !== undefined && { two: seen !== 1, with: fits && (asks === 'quantity' ? fits : formatNumber(fits, places)) };
  if (row) return <><LineSum row={row} asks={asks} places={places} /><Verdict fits={lineFits(row)} open={open} places={places} makes={lineMakes(row)} says={row.line_total} item={kind !== 'choose' ? itemName(values, part, say) : undefined} /></>;
  if (part === 'totals') return <><Totals values={values} asks={asks} /><Verdict fits={totalsFit(values)} open={open} places={places} makes={totalsMake(values)} says={values.total} /></>;
  if (part === 'line list') {
    if (!values.lines.length) return null;
    const makes = linesMake(values);
    return (
      <>
        {kind === 'fits' && <p className="body">{makes === null || values.subtotal === null ? say('We could not add up the lines.', 'لم نتمكّن من جمع الأسطر.') : <>{say('The lines add up to ', 'مجموع الأسطر ')}<N v={makes} places={places} />{say(', but the paper says ', '، لكن المكتوب ')}<N v={values.subtotal} places={places} />{say(' before VAT.', ' قبل الضريبة.')}</>}</p>}
        <ul className="ak-lines">{values.lines.map((l, i) => <li key={i} className="q-line"><bdi className="body">{l.description ?? '–'}</bdi><Money value={l.line_total} currency={values.currency ?? undefined} bare /></li>)}</ul>
      </>
    );
  }
  if (kind === 'choose') return null;
  const value = values[part as 'supplier'];
  if (part === 'total_lbp') return <>
    <p><Money value={value} currency="LBP" size="l" /></p>
    {kind === 'fits' && values.total && <p className="body q-why">{say('That is very little next to ', 'هذا قليل جداً مقابل ')}<Money value={values.total} currency={values.currency ?? undefined} />{say('. Please count the digits on the paper.', '. عُدّ الأرقام على الورقة من فضلك.')}</p>}
  </>;
  return <p className="number-l"><bdi>{part === 'date' && value ? shortDate(value) : value}</bdi></p>;
}
const N = ({ v, places }: { v: string; places: number }) => <bdi dir="ltr">{formatNumber(v, places)}</bdi>;

function Unknown() {
  const say = useSay();
  return <span className="ak-q" role="img" aria-label={say('not clear', 'غير واضح')}>{say('?', '؟')}</span>;
}
function LineSum({ row, asks, places }: { row: Row<string>; asks?: string; places: number }) {
  const cell = (key: 'quantity' | 'unit_price' | 'discount' | 'line_total') => (asks === key || row[key] === null ? <Unknown /> : <span>{key === 'quantity' ? row[key] : formatNumber(row[key]!, places)}</span>);
  return <p className="ak-sum number-l" dir="ltr">{cell('quantity')}<i>×</i>{cell('unit_price')}{(asks === 'discount' || row.discount !== '0') && <><i>−</i>{cell('discount')}</>}<span className="q-makes"><i>=</i>{cell('line_total')}</span></p>;
}
function Totals({ values, asks }: { values: Values; asks?: string }) {
  const say = useSay(), name = { subtotal: say('Subtotal', 'المجموع قبل الضريبة'), tax: say('VAT', 'الضريبة'), shipping: say('Shipping', 'النقل'), rounding: say('Rounding', 'التدوير'), total: say('Total', 'المجموع العام') };
  return <dl className="q-totals">{TOTALS.filter((key) => asks === key || key === 'total' || values[key] !== '0').map((key) => <div key={key} className="body"><dt>{name[key]}</dt><dd>{asks === key || values[key] === null ? <Unknown /> : <Money value={values[key]} currency={values.currency ?? undefined} bare size={key === 'total' ? 'l' : 'normal'} />}</dd></div>)}</dl>;
}

/** Says why, before the person decides. */
function Verdict({ open, places, fits, makes, says, item }: { /** nobody has chosen yet */ open: false | { two: boolean; with?: string }; places: number; fits: boolean; makes: string | null; says: string | null; item?: string }) {
  const say = useSay();
  return (
    <p className="body q-why" role="status">
      {item && <><bdi>{item}</bdi>{say(': ', ': ')}</>}
      {open ? <>{open.two ? say('Akeed read two different numbers here.', 'قرأ أكيد رقمين مختلفين هنا.') : say('Akeed could read this number only once.', 'لم يقرأ أكيد هذا الرقم إلا مرّة واحدة.')}{open.with && <>{say(' With ', ' مع ')}<bdi dir="ltr">{open.with}</bdi>{say(', the sum fits.', ' يصبح الحساب صحيحاً.')}</>}</>
        : makes === null || says === null ? null
        : fits ? say('It fits.', 'الحساب صحيح.')
          : <>{say('That makes ', 'هذا يساوي ')}<N v={makes} places={places} />{say(', but the paper says ', '، لكن المكتوب ')}<N v={says} places={places} />.</>}
    </p>
  );
}

/** What the two readings saw, side by side. */
function Readings({ q, values, pick, onPick, onNear }: { q: Q; values: Values; pick?: string; onPick: (v: string) => void; onNear: (v?: string) => void }) {
  const say = useSay(), lang = useLang(), { part, key } = q, options = q.values!, suggested = fitting(q, values);
  const number = options.every(isNumber) && part !== 'invoice_number';
  const text = (v: string) => (number ? (key === 'quantity' ? v : formatNumber(v, part === 'total_lbp' || values.currency === 'LBP' ? 0 : 2)) : part === 'date' ? longDate(v, lang) : part === 'currency' ? currencyName(v, say) : v);
  // the writing on the paper can be either: 8 and ٨
  const note = (v: string) => (number ? <bdi dir="ltr">{arabicDigits(text(v)).replaceAll(',', '٬')}</bdi> : part === 'date' ? <bdi dir="ltr">{shortDate(v)}</bdi> : undefined);
  const longest = Math.max(...options.map((v) => text(v).length)), big = number && longest < 6;
  return (
    <div className={`ak-choice ak-choice--${big ? `answers ${longest < 3 ? 'q-big' : ''}` : 'halves'}`} role="group" aria-label={say('What does the paper say?', 'ما المكتوب على الورقة؟')} onPointerLeave={() => onNear()}>
      {options.map((v) => (
        <button key={v} type="button" className={`ak-plain ak-choice-one ${pick === v ? 'is-on' : ''} ${suggested === v && !pick ? 'is-suggested' : ''}`} onClick={() => onPick(v)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') onNear(v); }} onFocus={() => onNear(v)} onBlur={() => onNear()}>
          <span className={big ? 'number-xl' : 'heading'}><bdi dir={number ? 'ltr' : undefined}>{text(v)}</bdi></span>{note(v) && <span className={big ? 'ak-answer-ar' : 'body'}>{note(v)}</span>}
        </button>
      ))}
    </div>
  );
}
