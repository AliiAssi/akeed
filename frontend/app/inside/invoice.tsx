import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import { ApiError, deleteInvoice, deletePhoto, editInvoice, getInvoice, tellInvoice, type Edit, type Invoice } from '../api';
import { nextQuestion, save, toSend, type Work } from '../invoice/ask';
import { PartForm } from '../invoice/form';
import '../invoice/invoice.css';
import { Beside, Question, QuestionsLeft } from '../invoice/question';
import { Button, Dialog, EmptyState, Icon, Line, Notice } from '../ui/base';
import { longDate, useLang, useSay } from '../ui/core';
import { AppFrame } from '../ui/frames';
import { InvoiceSheet, PhotoInput, ReadingProgress, sheetOf } from '../ui/invoice';
import { Copies } from './copies';
import { Loading } from './parts';
import { monthOf, useGo, usePicture, usePoll, useShop } from './shop';

const ALL = ['supplier', 'invoice_number', 'date', 'currency', 'line list', 'totals', 'total_lbp'];

/** One address, and what the invoice needs right now: waiting, an answer, a yes, or nothing. */
export default function InvoicePage() {
  const id = Number(useParams().id);
  return <One key={id} id={id} />;
}

type Problem = 'changed' | 'not_saved' | 'missing' | 'failed';

function One({ id }: { id: number }) {
  const say = useSay(), go = useGo(), { shop, find, put, drop, readingSince, setMonth, setApproved, uploads } = useShop();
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
  const last = useRef(face);
  useEffect(() => {
    if (last.current === face) return;
    last.current = face;
    scrollTo({ top: 0, behavior: 'instant' });
    side.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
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

  if (gone) return (
    <AppFrame title={shop?.name ?? ''} back={() => go()}>
      {gone === 'missing' ? <EmptyState kind="missing" title={say('This invoice is not here', 'هذه الفاتورة ليست هنا')} action={<Button onClick={() => go()}>{say('All invoices', 'كل الفواتير')}</Button>}>{say('It was deleted, or it belongs to another shop.', 'حُذفت، أو هي لمحل آخر.')}</EmptyState>
        : <EmptyState kind="problem" title={say('The invoice did not load', 'لم تُحمّل الفاتورة')} action={<Button onClick={() => { setGone(undefined); load().catch(() => {}); }}>{say('Try again', 'إعادة المحاولة')}</Button>}>{say('Check the internet and try again.', 'تحقّق من الإنترنت وحاول من جديد.')}</EmptyState>}
    </AppFrame>
  );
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
  const approve = () => attempt(async () => {
    const now = await tellInvoice(id, 'approve');
    put(now); setMonth(monthOf(now)); setApproved(now);
    // the total flies into the number of its month
    const page = document.documentElement.classList;
    page.add('is-recording');
    setTimeout(() => page.remove('is-recording'), 1500);
    go('', { viewTransition: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  });
  const remove = () => attempt(async () => { await deleteInvoice(id); drop(id); go(); });
  const tell = (what: 'reopen' | 'read-again') => attempt(() => tellInvoice(id, what).then(show));

  const { status, values, has_photo } = invoice, open = status !== 'reading' && status !== 'approved';
  const words: Record<Problem, [string, string]> = {
    changed: [say('This invoice changed in the meantime', 'تغيّرت هذه الفاتورة في هذه الأثناء'), say('You see the newest version.', 'ترى الآن أحدث نسخة.')],
    not_saved: [say('Your answer was not saved', 'لم يُحفظ جوابك'), say('Check the internet, then answer again.', 'تحقّق من الإنترنت ثم أجب من جديد.')],
    missing: [say('Something is still missing', 'ما زالت هناك معلومة ناقصة'), say('An approved invoice needs a supplier, a date, a currency and a total.', 'لتسجيل الفاتورة يجب أن يكون لها مورّد وتاريخ وعملة ومجموع.')],
    failed: [say('That did not work', 'لم ينجح ذلك'), say('Check the internet and try again.', 'تحقّق من الإنترنت وحاول من جديد.')],
  };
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
        <div className="s-only-touch"><PhotoInput kind="buttons" next onPhotos={(files) => { uploads?.add(files); go('add/'); }} /></div>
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
    if (question) return (
      <>
        <QuestionsLeft work={work} />
        <Question key={answers} work={work} onWork={answered} send={send} onLater={() => go()} />
      </>
    );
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

  return (
    <AppFrame className="s-one" title={shop?.name ?? ''} back={() => go(editing ? `invoices/${id}` : '', editing ? { replace: true } : undefined)}
      actions={open && <button type="button" className="ak-iconbtn" aria-label={say('Delete this invoice', 'حذف هذه الفاتورة')} onClick={() => setAsking('delete')}><Icon name="trash" /></button>}>
      <Beside side={side} entry={status === 'approved'} photo={picture ?? (!has_photo ? 'deleted' : picture === null ? 'problem' : 'loading')}>
        {problem && <Notice tone="problem" title={words[problem][0]}>{words[problem][1]}</Notice>}
        {content()}
      </Beside>
      <Sure open={asking === 'delete'} busy={busy} onClose={() => setAsking(undefined)} onYes={remove} title={say('Delete this invoice?', 'حذف هذه الفاتورة؟')} yes={say('Delete', 'حذف')}>{say('The photo and the numbers cannot come back.', 'لا يمكن استرجاع الصورة ولا الأرقام.')}</Sure>
      <Sure open={asking === 'photo'} busy={busy} onClose={() => setAsking(undefined)} onYes={() => attempt(() => deletePhoto(id).then(show))} title={say('Delete the photo?', 'حذف الصورة؟')} yes={say('Delete the photo', 'حذف الصورة')}>{say('The numbers stay. The photo cannot come back.', 'تبقى الأرقام، ولا يمكن استرجاع الصورة.')}</Sure>
      <Sure open={asking === 'reopen'} busy={busy} onClose={() => setAsking(undefined)} onYes={() => tell('reopen')} calm title={say('Reopen this invoice?', 'إعادة فتح هذه الفاتورة؟')} yes={say('Reopen', 'إعادة فتح')}>{say('It leaves the total of its month until it is approved again.', 'تخرج من مجموع شهرها إلى أن تُسجّل من جديد.')}</Sure>
    </AppFrame>
  );
}

/** Asks once more before something that is hard to undo. */
function Sure({ open, busy, calm, title, yes, onYes, onClose, children }: { open: boolean; busy: boolean; calm?: boolean; title: string; yes: string; onYes: () => void; onClose: () => void; children: ReactNode }) {
  const say = useSay();
  return <Dialog title={title} open={open} onClose={onClose} actions={<><Button kind={calm ? 'primary' : 'danger'} busy={busy} onClick={onYes}>{yes}</Button><Button kind="quiet" onClick={onClose}>{say('Cancel', 'إلغاء')}</Button></>}><p className="body">{children}</p></Dialog>;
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
