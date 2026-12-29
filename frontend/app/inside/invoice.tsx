import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import { ApiError, deleteInvoice, deletePhoto, editInvoice, getInvoice, tellInvoice, type Edit, type Invoice } from '../api';
import { nextQuestion, questionsLeft, save, toSend, type Work } from '../invoice/ask';
import { PartForm } from '../invoice/form';
import { Beside, Question, QuestionsLeft } from '../invoice/question';
import { Button, EmptyState, Icon, Line, Notice } from '../ui/base';
import { longDate, plural, useLang, useMedia, useSay } from '../ui/core';
import { AppFrame } from '../ui/frames';
import { InvoiceSheet, PhotoInput, ReadingProgress, sheetOf } from '../ui/invoice';
import { Bench, Paper } from './bench';
import { Copies } from './copies';
import { Loading, Sure } from './parts';
import { monthOf, nextOf, queueOf, ShopContext, useGo, usePicture, usePoll, useShop, WIDE } from './shop';

const ALL = ['supplier', 'invoice_number', 'date', 'currency', 'line list', 'totals', 'total_lbp'];

/** One address, and what the invoice needs right now: waiting, an answer, a yes, or nothing. */
export default function InvoicePage() {
  const id = Number(useParams().id);
  return useContext(ShopContext) ? <One key={id} id={id} /> : <ToClient key={id} id={id} />;
}

/** An accountant opened a link that only says which invoice: to the shop it belongs to. */
function ToClient({ id }: { id: number }) {
  const go = useGo(), [gone, setGone] = useState<'missing' | 'problem'>();
  const look = () => { setGone(undefined); getInvoice(id).then(({ shop_id }) => go(`shops/${shop_id}/invoices/${id}`, { replace: true }), (e: ApiError) => setGone(e.code === 'not_found' ? 'missing' : 'problem')); };
  useEffect(look, []);
  return gone ? <Gone why={gone} title="" onAgain={look} /> : <Loading title="" />;
}
function Gone({ why, title, onAgain }: { why: 'missing' | 'problem'; title: string; onAgain: () => void }) {
  const say = useSay(), go = useGo();
  return (
    <AppFrame title={title} back={() => go()}>
      {why === 'missing' ? <EmptyState kind="missing" title={say('This invoice is not here', 'هذه الفاتورة ليست هنا')} action={<Button onClick={() => go()}>{say('All invoices', 'كل الفواتير')}</Button>}>{say('It was deleted, or it belongs to another shop.', 'حُذفت، أو هي لمحل آخر.')}</EmptyState>
        : <EmptyState kind="problem" title={say('The invoice did not load', 'لم تُحمّل الفاتورة')} action={<Button onClick={onAgain}>{say('Try again', 'إعادة المحاولة')}</Button>}>{say('Check the internet and try again.', 'تحقّق من الإنترنت وحاول من جديد.')}</EmptyState>}
    </AppFrame>
  );
}

type Problem = 'changed' | 'not_saved' | 'missing' | 'failed' | 'answer_first';

function One({ id }: { id: number }) {
  const say = useSay(), lang = useLang(), go = useGo(), { client, shop, open: list, month, find, put, drop, readingSince, setMonth, setApproved, uploads } = useShop();
  // the accountant has a desk of their own, on a screen that is wide enough
  const desk = useMedia(WIDE) && client !== undefined;
  const [invoice, setInvoice] = useState(() => find(id)), [kept, setKept] = useState<string[]>([]), [answers, setAnswers] = useState(0), [read, setRead] = useState(false);
  const [gone, setGone] = useState<'missing' | 'problem'>(), [problem, setProblem] = useState<Problem>(), [asking, setAsking] = useState<'delete' | 'reopen' | 'photo'>(), [busy, setBusy] = useState(false);
  const editing = /\/edit\/?$/.test(useLocation().pathname), side = useRef<HTMLDivElement>(null), picture = usePicture(invoice?.has_photo ? id : undefined);

  const show = (next: Invoice) => { setInvoice(next); put(next); };
  const load = () => getInvoice(id).then((now) => { setGone(undefined); show(now); return now; }, (e: ApiError) => { if (e.code === 'not_found') { drop(id); setGone('missing'); } else if (!invoice) setGone('problem'); throw e; });
  useEffect(() => { scrollTo({ top: 0, behavior: 'instant' }); load().catch(() => { /* shown */ }); }, []);

  const reading = invoice?.status === 'reading';
  const askAgain = async () => {
    const now = await getInvoice(id);
    if (now.status === 'reading') return;
    setRead(true); // the wave goes straight, and then the page moves on
    await new Promise((r) => setTimeout(r, 900));
    setRead(false);
    show(now);
  };
  usePoll(reading, askAgain);

  // What is asked right now. A new one starts at its title, also for people who listen to the page
  const face = !invoice ? 'none' : reading ? 'reading' : invoice.status === 'approved' ? 'approved' : editing ? 'edit' : invoice.status === 'failed' ? 'failed' : invoice.possible_duplicate_of.length ? 'copies' : invoice.flags.length ? `ask${answers}` : 'ready';
  const last = useRef(desk ? 'none' : face);
  useEffect(() => {
    const before = last.current, box = side.current;
    if (before === face) return;
    last.current = face;
    scrollTo({ top: 0, behavior: 'instant' });
    // at the desk the hands are on the keyboard: after the last answer Enter approves, and a field can be typed in at once
    const at = desk && (box?.querySelector<HTMLElement>(before.startsWith('ask') && face === 'ready' ? '.s-yes button' : '.q-form input') ?? null);
    (at || box?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
  }, [face]);

  /** Runs something, and says in one sentence what went wrong. */
  const attempt = async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    if (busy) return;
    setBusy(true); setProblem(undefined);
    try { return await work(); } catch (e) {
      const { code } = e as ApiError;
      // somebody else changed it, or it needs an answer first: the newest one shows what to do
      if (['conflict', 'invalid_change', 'open_questions', 'possible_duplicate', 'not_found'].includes(code)) { setProblem('changed'); await load().catch(() => {}); }
      else if (code === 'missing_values') { setProblem('missing'); go(`invoices/${id}/edit`); }
      else setProblem('failed');
    } finally { setBusy(false); setAsking(undefined); }
  };

  if (gone) return <Gone why={gone} title={shop?.name ?? ''} onAgain={() => { setGone(undefined); load().catch(() => {}); }} />;
  if (!invoice) return <Loading title={shop?.name ?? ''} />;

  const work: Work = { state: invoice, kept }, question = nextQuestion(work);
  /** An answer goes to the API first. What comes back is what everybody sees. */
  const send = async (next: Work): Promise<Work> => {
    setProblem(undefined);
    const edit = toSend(invoice.values, next);
    if (!edit) return { ...next, state: invoice };
    try { return { kept: next.kept, state: await editInvoice(id, edit) }; } catch (e) {
      if (['conflict', 'invalid_change', 'not_found'].includes((e as ApiError).code)) { setProblem('changed'); await load().catch(() => {}); } else setProblem('not_saved');
      throw e;
    }
  };
  const answered = (next: Work) => { setKept(next.kept); setAnswers(answers + 1); if (next.state !== invoice) show(next.state as Invoice); };
  const change = (edit: Edit) => attempt(() => editInvoice(id, edit).then(show));
  const saveForm = (values: Invoice['values'], sure: string[]) => attempt(async () => {
    const next = save(work, values, sure), edit = toSend(invoice.values, next);
    if (edit) { const now = await editInvoice(id, edit); setKept(next.kept); setAnswers(answers + 1); show(now); }
    go(`invoices/${id}`, { replace: true });
  });
  /** At the desk: to the next one that is still open, or back to the month after the last. */
  const onward = () => { const next = desk && nextOf(queueOf(list, month), id); go(next ? `invoices/${next.id}` : '', { replace: desk }); };
  const approve = () => attempt(async () => {
    const now = await tellInvoice(id, 'approve');
    put(now); setApproved(now);
    if (desk) return onward();
    if (client === undefined) setMonth(monthOf(now));
    // the total flies into the number of its month
    const page = document.documentElement.classList;
    page.add('is-recording');
    setTimeout(() => page.remove('is-recording'), 1500);
    go('', { viewTransition: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  });
  const remove = () => attempt(async () => { await deleteInvoice(id); drop(id); onward(); });
  const tell = (what: 'reopen' | 'read-again') => attempt(() => tellInvoice(id, what).then(show));

  const { status, values, has_photo } = invoice, left = question ? questionsLeft(work) : 1, open = status !== 'reading' && status !== 'approved';
  const words: Record<Problem, [string, string]> = {
    changed: [say('This invoice changed in the meantime', 'تغيّرت هذه الفاتورة في هذه الأثناء'), say('You see the newest version.', 'ترى الآن أحدث نسخة.')],
    not_saved: [say('Your answer was not saved', 'لم يُحفظ جوابك'), say('Check the internet, then answer again.', 'تحقّق من الإنترنت ثم أجب من جديد.')],
    missing: [say('Something is still missing', 'ما زالت هناك معلومة ناقصة'), say('An approved invoice needs a supplier, a date, a currency and a total.', 'لتسجيل الفاتورة يجب أن يكون لها مورّد وتاريخ وعملة ومجموع.')],
    answer_first: [plural(lang, left, { en: ['Answer the question first', 'Answer the # questions first'], ar: { one: 'أجب عن السؤال أولاً', two: 'أجب عن السؤالين أولاً', few: 'أجب عن # أسئلة أولاً', other: 'أجب عن # سؤالاً أولاً' } }), ''],
    failed: [say('That did not work', 'لم ينجح ذلك'), say('Check the internet and try again.', 'تحقّق من الإنترنت وحاول من جديد.')],
  };
  const link = `${location.origin}/${lang}/app/invoices/${id}`;
  const title = (text: ReactNode) => <h1 className="q-title" tabIndex={-1}>{text}</h1>;
  const edit = <Button icon="edit" onClick={() => go(`invoices/${id}/edit`)}>{say('Edit', 'تعديل')}</Button>;

  const content = () => {
    if (reading) return (
      <section className="q w-reading">
        <ReadingProgress since={readingSince(id)} done={read}>{(seconds) => (
          <div>
            {title(read ? say('Read twice', 'قُرئت مرّتين') : say('Akeed is reading the invoice twice', 'أكيد يقرأ الفاتورة مرّتين'))}
            <p className="body" role="status">{read ? '' : seconds < 60 ? say('You can leave this page. Akeed goes on reading.', 'يمكنك مغادرة الصفحة. أكيد يتابع القراءة.') : say('It is taking longer than usual. You can leave this page.', 'الأمر يستغرق وقتاً أطول من المعتاد. يمكنك مغادرة الصفحة.')}</p>
          </div>
        )}</ReadingProgress>
        <div className="s-only-touch"><PhotoInput kind="buttons" next onPhotos={(files) => { uploads.add(shop!.id, files); go('add/'); }} /></div>
        <div className="ak-row"><Button kind="quiet" onClick={() => go()}>{say('All invoices', 'كل الفواتير')}</Button></div>
      </section>
    );
    if (status === 'approved') return (
      <section className="q">
        <Line state="sure" height={44} weight={9} />
        <div>
          {title(say('Approved', 'مسجّلة'))}
          <p className="body">{invoice.approved_at && <Approved by={invoice.approved_by} at={invoice.approved_at} />}</p>
        </div>
        <InvoiceSheet invoice={sheetOf(values)} />
        <div className="ak-row q-go"><Button icon="undo" onClick={() => setAsking('reopen')}>{say('Reopen', 'إعادة فتح')}</Button>{has_photo && <Button kind="quiet" onClick={() => setAsking('photo')}>{say('Delete the photo', 'حذف الصورة')}</Button>}</div>
      </section>
    );
    if (editing) return (
      <section className="q">
        {title(status === 'failed' ? say('Type the invoice', 'اكتب الفاتورة') : say('Change the invoice', 'تعديل الفاتورة'))}
        <PartForm parts={ALL} values={values} onSave={saveForm} onBack={() => go(`invoices/${id}`, { replace: true })} busy={busy} />
      </section>
    );
    if (status === 'failed') return <Failed invoice={invoice} busy={busy} title={title} onRead={() => tell('read-again')} onType={() => go(`invoices/${id}/edit`)} onDelete={() => setAsking('delete')} />;
    if (invoice.possible_duplicate_of.length) return <Copies key={invoice.possible_duplicate_of[0]} invoice={invoice} busy={busy} onSame={() => setAsking('delete')} onOther={(other) => change({ not_duplicate_of: [other] })} onGone={() => { load().catch(() => {}); }} />;
    const answer = question && <><QuestionsLeft work={work} /><Question key={answers} work={work} onWork={answered} send={send} onLater={onward} small={desk} /></>;
    if (desk) return (
      <>
        <Paper invoice={invoice} asked={question?.part} note={problem} />
        <div className="d-ask">
          {answer ?? <section className="q">{title(say('Is everything right?', 'هل كل شيء صحيح؟'))}<p className="small">{say('Compare it with the photo. Akeed can be wrong without noticing.', 'قارنها مع الصورة. قد يخطئ أكيد دون أن ينتبه.')}</p><div className="s-yes"><Button kind="primary" icon="check" busy={busy} onClick={approve}>{say('Approve invoice', 'تسجيل الفاتورة')}</Button></div></section>}
          <div className="ak-row d-more">
            <Button kind="quiet" size="control" icon="edit" onClick={() => go(`invoices/${id}/edit`, { replace: true })}>{say('Edit', 'تعديل')}</Button>
            {/* the person chooses whom to send it to: Akeed sends nothing */}
            <Button kind="quiet" size="control" icon="share" href={`https://wa.me/?text=${encodeURIComponent(say(`Can you check this invoice? ${link}`, `هل يمكنك مراجعة هذه الفاتورة؟ ${link}`))}`}>{say('Ask the shop', 'سؤال المحل')}</Button>
          </div>
        </div>
      </>
    );
    if (answer) return answer;
    return (
      <section className="q">
        <div>
          {title(say('Is everything right?', 'هل كل شيء صحيح؟'))}
          <p className="body">{say('Please compare it with the photo. Akeed can be wrong without noticing.', 'قارنها مع الصورة من فضلك. قد يخطئ أكيد دون أن ينتبه.')}</p>
        </div>
        <InvoiceSheet invoice={sheetOf(values)} />
        <div className="ak-row s-yes"><Button kind="primary" icon="check" busy={busy} onClick={approve}>{say('Yes, approve invoice', 'نعم، تسجيل الفاتورة')}</Button>{edit}</div>
      </section>
    );
  };

  const photo = picture ?? (!has_photo ? 'deleted' : picture === null ? 'problem' : 'loading'), back = () => go(editing ? `invoices/${id}` : '', editing ? { replace: true } : undefined);
  const trash = open && <button type="button" className="ak-iconbtn" aria-label={say('Delete this invoice', 'حذف هذه الفاتورة')} onClick={() => setAsking('delete')}><Icon name="trash" /></button>;
  const inside = <>{problem && <Notice tone="problem" title={words[problem][0]}>{words[problem][1]}</Notice>}{content()}</>;
  return (
    <>
      {desk ? (
        <Bench id={id} photo={photo} side={side} entry={status === 'approved'} onBack={back} actions={trash} onEdit={open && !editing ? () => go(`invoices/${id}/edit`, { replace: true }) : undefined}
          onApprove={!open || editing || busy || status === 'failed' ? undefined : question || invoice.possible_duplicate_of.length ? () => setProblem('answer_first') : approve}>{inside}</Bench>
      ) : <AppFrame className="s-one" title={shop?.name ?? ''} back={back} actions={trash}><Beside side={side} entry={status === 'approved'} photo={photo}>{inside}</Beside></AppFrame>}
      <Sure open={asking === 'delete'} busy={busy} onClose={() => setAsking(undefined)} onYes={remove} title={say('Delete this invoice?', 'حذف هذه الفاتورة؟')} yes={say('Delete', 'حذف')}>{say('The photo and the numbers cannot come back.', 'لا يمكن استرجاع الصورة ولا الأرقام.')}</Sure>
      <Sure open={asking === 'photo'} busy={busy} onClose={() => setAsking(undefined)} onYes={() => attempt(() => deletePhoto(id).then(show))} title={say('Delete the photo?', 'حذف الصورة؟')} yes={say('Delete the photo', 'حذف الصورة')}>{say('The numbers stay. The photo cannot come back.', 'تبقى الأرقام، ولا يمكن استرجاع الصورة.')}</Sure>
      <Sure open={asking === 'reopen'} busy={busy} onClose={() => setAsking(undefined)} onYes={() => tell('reopen')} calm title={say('Reopen this invoice?', 'إعادة فتح هذه الفاتورة؟')} yes={say('Reopen', 'إعادة فتح')}>{say('It leaves the total of its month until it is approved again.', 'تخرج من مجموع شهرها إلى أن تُسجّل من جديد.')}</Sure>
    </>
  );
}

function Approved({ by, at }: { by: string | null; at: string }) {
  const say = useSay(), lang = useLang(), date = longDate(at.slice(0, 10), lang);
  return by ? <>{say('By ', 'سجّلها ')}<bdi>{by}</bdi>{say(', on ', ' في ')}<bdi>{date}</bdi></> : <bdi>{date}</bdi>;
}

function Failed({ invoice: { failure, has_photo }, busy, title, onRead, onType, onDelete }: { invoice: Invoice; busy: boolean; title: (text: string) => ReactNode; onRead: () => void; onType: () => void; onDelete: () => void }) {
  const say = useSay(), hour = new Date();
  hour.setUTCHours(8, 0, 0, 0); // when Google counts from zero again
  const clock = `${hour.getHours()}:${String(hour.getMinutes()).padStart(2, '0')}`, again = has_photo && failure !== 'bad_file' && failure !== 'photo_missing';
  const why = failure === 'bad_file' ? say('The photo could not be opened. Take it again.', 'لم تُفتح الصورة. صوّرها من جديد.')
    : failure === 'photo_missing' ? say('The photo is no longer there.', 'لم تعد الصورة موجودة.')
    : failure === 'daily_limit' ? say(`Today’s free readings are used up. Read it again after ${clock}.`, `انتهت القراءات المجانية لهذا اليوم. أعد القراءة بعد الساعة ${clock}.`)
    : say('The reader did not finish. This is not your fault.', 'لم تكتمل القراءة. الخلل ليس منك.');
  return (
    <section className="q">
      <Line state="broken" height={44} weight={7} />
      <div>{title(say('We could not read this invoice', 'لم نتمكّن من قراءة هذه الفاتورة'))}<p className="body">{why}</p></div>
      <div className="ak-row q-go">
        {again && <Button kind="primary" busy={busy} onClick={onRead}>{say('Read again', 'إعادة القراءة')}</Button>}
        <Button kind={again ? 'secondary' : 'primary'} icon="keyboard" onClick={onType}>{say('Type it myself', 'كتابتها بنفسي')}</Button>
        <Button kind="quiet" onClick={onDelete}>{say('Delete', 'حذف')}</Button>
      </div>
    </section>
  );
}
