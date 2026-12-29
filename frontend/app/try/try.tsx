import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { flushSync } from 'react-dom';
import { ApiError, guestStatus, readAsGuest, type GuestReading, type GuestStatus } from '../api';
import { PHOTO, SAMPLES } from '../home/samples';
import { nextQuestion, questionsLeft, save, type Work } from '../invoice/ask';
import { PartForm } from '../invoice/form';
import '../invoice/invoice.css';
import { Question } from '../invoice/question';
import { publicMeta } from '../meta';
import { PhotoError, preparePhoto, type PhotoProblem } from '../photos';
import { Button, Line, Notice } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { Digit } from '../ui/digit';
import { InvoiceSheet, PhotoView, ReadingProgress, sheetOf } from '../ui/invoice';
import { SiteFrame } from '../ui/site';
import './try.css';

export const meta = publicMeta('try/',
  ['Try Akeed with one invoice, no account needed', 'Pick one of our sample invoices or one of yours. Akeed reads it twice, asks where it is not sure, and gives you the entry as an Excel file.'],
  ['جرّب أكيد بفاتورة واحدة، بلا حساب', 'اختر نموذجاً من عندنا أو فاتورة من عندك. يقرأها أكيد مرّتين، ويسألك حيث لا يكون متأكّداً، ثم يعطيك القيد في ملف Excel.']);

interface Paper { sample?: number; send: number | Blob; url: string; width: number; height: number; pages?: number }
type Step = { at: 'choose' } | { at: 'look' | 'reading'; paper: Paper; since: number; done?: boolean } | { at: 'check'; paper: Paper; work: Work; saved: boolean; asked: number; editing?: boolean };
type Problem = { code: string; until?: string };

const sampleOf = (id: number): Paper | undefined => { const s = SAMPLES.find((x) => x.id === id); return s && { sample: id, send: id, url: s.photo, ...PHOTO }; };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The paper that was picked glides to its new place, where the browser can do that. */
function glide(change: () => void) {
  if (!document.startViewTransition || calm()) return change();
  document.startViewTransition(() => flushSync(change));
}

/** Pick an invoice, let Akeed read it, answer its questions, get the entry. Nothing is stored: it all lives in this page. */
export default function TryIt() {
  const say = useSay(), [step, go] = useState<Step>({ at: 'choose' }), [guest, setGuest] = useState<GuestStatus>(), [problem, setProblem] = useState<Problem>();
  const done = useRef(new Map<number, GuestReading>()), reading = useRef<AbortController>(undefined), side = useRef<HTMLDivElement>(null);
  const ask = () => { guestStatus().then(setGuest, () => { /* the page works without the number of readings */ }); };
  useLayoutEffect(() => {
    const paper = sampleOf(Number(new URLSearchParams(location.search).get('sample')));
    if (paper) go({ at: 'look', paper, since: 0 });
    document.documentElement.classList.remove('has-step'); // see FIRST_SCRIPT
  }, []);
  useEffect(() => { ask(); return () => reading.current?.abort(); }, []);

  const paper = 'paper' in step ? step.paper : undefined, turn = step.at === 'check' ? `${step.asked}${step.editing ? 'e' : ''}` : step.at;
  // A new step starts at its title, also for people who listen to the page
  const last = useRef(turn);
  useEffect(() => {
    if (last.current === turn) return;
    last.current = turn;
    scrollTo({ top: 0, behavior: 'instant' });
    (side.current ?? document).querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [turn]);

  const pick = (next: Paper) => { setProblem(undefined); glide(() => go({ at: 'look', paper: next, since: 0 })); };
  const restart = () => { setProblem(undefined); glide(() => go({ at: 'choose' })); if (paper && !paper.sample) setTimeout(() => URL.revokeObjectURL(paper.url), 2000); };
  const read = async (what: Paper) => {
    const stop = new AbortController(), since = Date.now();
    reading.current = stop;
    setProblem(undefined);
    go({ at: 'reading', paper: what, since });
    try {
      const before = what.sample ? done.current.get(what.sample) : undefined; // a sample is read once in a visit
      const { values, flags, saved } = before ?? await readAsGuest(what.send, stop.signal);
      if (what.sample) done.current.set(what.sample, { values, flags, saved, reads_left: 0 });
      if (stop.signal.aborted) return;
      go({ at: 'reading', paper: what, since, done: true }); // the wave goes straight
      await new Promise((r) => setTimeout(r, calm() ? 200 : 1000));
      if (!stop.signal.aborted) go({ at: 'check', paper: what, work: { state: { values, flags, confirmed: [] }, kept: [] }, saved, asked: 0 });
    } catch (e) {
      const { code, details: about } = e instanceof ApiError ? e : new ApiError('internal_error'), details = about as { limit?: string; resets_at?: string } | undefined;
      if (!stop.signal.aborted) setProblem({ code: details?.limit === 'everybody' ? 'everybody' : code, until: details?.resets_at });
      go({ at: 'look', paper: what, since: 0 });
    }
    ask();
  };

  if (step.at === 'choose') return <SiteFrame path="try/" field={<Choose guest={guest} onPick={pick} />} />;
  const question = step.at === 'check' && nextQuestion(step.work), entry = step.at === 'check' && !question && !step.editing;
  return (
    <SiteFrame path="try/">
      <div className="t-work">
        <div className="t-photo ak-stage"><PhotoView src={step.paper.url} alt={say('The invoice', 'الفاتورة')} width={step.paper.width} height={step.paper.height} kind="stage" /></div>
        <div ref={side} className={`t-side is-${entry ? 'entry ak-site-field' : step.at}`}>
          <div className="t-side-in">
            {step.at === 'look' && <Look paper={step.paper} guest={guest} problem={problem} onRead={() => read(step.paper)} onOther={restart} />}
            {step.at === 'reading' && <Reading since={step.since} done={step.done} onCancel={() => { reading.current?.abort(); go({ at: 'look', paper: step.paper, since: 0 }); }} />}
            {step.at === 'check' && (() => {
              const next = (work: Work) => go({ ...step, work, asked: step.asked + 1, editing: false });
              return (
                <>
                  {step.saved && !step.asked && <Notice title={say('This is a reading we kept from before', 'هذه قراءة محفوظة من قبل')}>{say('Today’s live readings are used up, or the reader did not answer.', 'انتهت القراءات المباشرة لهذا اليوم، أو لم يُجب القارئ.')}</Notice>}
                  {step.editing ? <section className="q"><h1 className="q-title" tabIndex={-1}>{say('Change the entry', 'تعديل القيد')}</h1><PartForm parts={['supplier', 'invoice_number', 'date', 'currency', 'line list', 'totals', 'total_lbp']} values={step.work.state.values} onSave={(v, sure) => next(save(step.work, v, sure))} onBack={() => go({ ...step, editing: false })} /></section>
                    : question ? <><Left open={questionsLeft(step.work)} /><Question key={step.asked} work={step.work} onWork={next} /></>
                      : <Entry work={step.work} asked={step.asked > 0} onEdit={() => go({ ...step, editing: true })} onOther={restart} />}
                </>
              );
            })()}
          </div>
        </div>
      </div>
    </SiteFrame>
  );
}

// ---------------------------------------------------------------- 1. pick an invoice
function Choose({ guest, onPick }: { guest?: GuestStatus; onPick: (p: Paper) => void }) {
  const say = useSay(), camera = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState<PhotoProblem>();
  const closed = !!guest && (guest.samples_only || !guest.reads_left);
  const names = [say('Arabic, with a total in lira', 'عربية، وفيها مجموع بالليرة'), say('English, with a discount', 'إنكليزية، وفيها حسم'), say('Both languages, with a mistake in it', 'باللغتين، وفيها خطأ')];
  const take = async (list: FileList | null) => {
    const file = list?.[0];
    if (!file || busy || closed) return;
    setBusy(true); setProblem(undefined);
    try { const { file: send, ...photo } = await preparePhoto(file); onPick({ send, ...photo }); } catch (e) { setProblem(e instanceof PhotoError ? e.problem : 'broken'); }
    setBusy(false);
  };
  const drop = { onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true); }, onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }, onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); } };
  const input = (ref: typeof camera, accept: string, capture?: 'environment') => <input ref={ref} hidden type="file" accept={accept} capture={capture} onChange={(e) => { void take(e.target.files); e.target.value = ''; }} />;
  const wrong = problem && {
    heic: say('We cannot open HEIC photos. On a phone, press “Take a photo”. On a computer, save it as JPEG first.', 'لا نستطيع فتح صور HEIC. من الهاتف، اضغط «تصوير فاتورة». ومن الحاسوب، احفظها أولاً بصيغة JPEG.'),
    other_file: say('Only photos and PDF files.', 'الصور وملفات PDF فقط.'), pdf: say('We could not open this PDF.', 'لم نتمكّن من فتح ملف PDF هذا.'), broken: say('We could not open this photo. Please take it again.', 'لم نتمكّن من فتح هذه الصورة. صوّرها من جديد من فضلك.'),
  }[problem];
  return (
    <section className={`t-pick ${over ? 'is-over' : ''}`} {...drop}>
      <div className="t-pick-head">
        <h1 className="display" tabIndex={-1}>{say('Pick an invoice', 'اختر فاتورة')}</h1>
        <p className="lead">{say('One of our samples, or one of yours.', 'نموذج من عندنا، أو فاتورة من عندك.')}</p>
      </div>
      <div className="t-table">
        <ul className="t-samples">
          {SAMPLES.map((s, i) => (
            <li key={s.id}><button type="button" className="t-sheet ak-plain" onClick={(e) => { e.currentTarget.querySelector('img')!.style.viewTransitionName = 'paper'; onPick(sampleOf(s.id)!); }}>
              <img src={s.photo} alt="" {...PHOTO} draggable={false} /><span className="label">{names[i]}</span>
            </button></li>
          ))}
        </ul>
        <div className="t-own">
          <div className="t-own-sheet">
            <h2 className="heading">{say('Yours', 'فاتورتك')}</h2>
            <p className="body t-own-drop">{busy ? say('Preparing the photo', 'تحضير الصورة') : over ? say('Let go to add', 'أفلت للإضافة') : say('Drop a photo or a PDF here.', 'أفلت هنا صورة أو ملف PDF.')}</p>
            <Line state={busy ? 'reading' : over ? 'sure' : 'ready'} height={30} weight={5} />
            {input(camera, 'image/*', 'environment')}{input(files, 'image/jpeg,image/png,application/pdf')}
            <div className="t-own-go ak-js">
              <Button kind="primary" icon="camera" className="t-camera" disabled={busy || closed} onClick={() => camera.current?.click()}>{say('Take a photo', 'تصوير فاتورة')}</Button>
              <Button icon="file" disabled={busy || closed} onClick={() => files.current?.click()}>{say('Photo or PDF', 'صورة أو PDF')}</Button>
            </div>
          </div>
          {wrong && <p className="label t-own-wrong" role="alert">{wrong}</p>}
        </div>
      </div>
      <p className="label ak-nojs">{say('To try Akeed, turn on JavaScript in your browser.', 'لتجربة أكيد، فعّل JavaScript في متصفّحك.')}</p>
      <p className="label t-left" role="status">{guest && <Readings guest={guest} />}</p>
    </section>
  );
}

/** 10:00 in the visitor's own time. */
function useClock() {
  const lang = useLang();
  return (iso: string) => <bdi dir="ltr">{new Date(iso).toLocaleTimeString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</bdi>;
}
function Readings({ guest: { reads_left, samples_only, resets_at } }: { guest: GuestStatus }) {
  const say = useSay(), lang = useLang(), clock = useClock();
  if (!reads_left) return <>{say('You have used today’s free readings. Come back after ', 'انتهت قراءاتك المجانية لهذا اليوم. عُد بعد الساعة ')}{clock(resets_at)}{say('.', '.')}</>;
  if (samples_only) return <>{say('You can read your own invoice again after ', 'يمكنك قراءة فاتورتك بعد الساعة ')}{clock(resets_at)}{say('. The samples still work.', '. النماذج متاحة الآن.')}</>;
  return plural(lang, reads_left, { en: ['# reading left today', '# readings left today'], ar: { one: 'بقيت لك قراءة واحدة اليوم', two: 'بقيت لك قراءتان اليوم', few: 'بقيت لك # قراءات اليوم', other: 'بقيت لك # قراءة اليوم' } });
}

// ---------------------------------------------------------------- 2. look at it, and let Akeed read it
function Look({ paper, guest, problem, onRead, onOther }: { paper: Paper; guest?: GuestStatus; problem?: Problem; onRead: () => void; onOther: () => void }) {
  const say = useSay(), lang = useLang(), clock = useClock(), pages = paper.pages ?? 1;
  const none = problem?.code === 'guest_limit' || problem?.code === 'everybody' || guest?.reads_left === 0;
  const after = problem?.until ? <>{clock(problem.until)}</> : null;
  const words: Record<string, [en: React.ReactNode, ar: React.ReactNode]> = {
    guest_limit: [<>You have used today’s free readings. Come back after {after}.</>, <>انتهت قراءاتك المجانية لهذا اليوم. عُد بعد الساعة {after}.</>],
    everybody: ['Everybody’s free readings for today are used up. Try a sample.', 'انتهت القراءات المجانية لجميع الزوّار اليوم. جرّب أحد النماذج.'],
    bad_file: ['We could not open this photo. Please take it again.', 'لم نتمكّن من فتح هذه الصورة. صوّرها من جديد من فضلك.'],
    reading_failed: ['We could not read this invoice. You did not lose a reading.', 'لم نتمكّن من قراءة هذه الفاتورة. لم تخسر قراءة.'],
    too_long: ['The reading took too long. Please try again.', 'استغرقت القراءة وقتاً طويلاً. حاول من جديد من فضلك.'],
    no_connection: ['No connection to Akeed. Check the internet and try again.', 'لا يوجد اتصال بأكيد. تحقّق من الإنترنت وحاول من جديد.'],
    internal_error: ['Something went wrong on our side. Please try again.', 'حدث خطأ من جهتنا. حاول من جديد من فضلك.'],
  };
  const text = problem && (words[problem.code] ?? words.internal_error!);
  return (
    <section className="q">
      <h1 className="q-title" tabIndex={-1}>{paper.sample ? say('This is a sample', 'هذا نموذج') : say('Is all of it on the photo?', 'هل تظهر الفاتورة كاملة؟')}</h1>
      <p className="lead">{say('Akeed reads it twice. Where it is not sure, it asks you.', 'يقرأها أكيد مرّتين. وحيث لا يكون متأكّداً، يسألك.')}</p>
      {pages > 1 && <p className="body">{plural(lang, pages, { en: ['', 'This PDF has # pages. Here we read the first one.'], ar: { two: 'في هذا الملف صفحتان. نقرأ هنا الصفحة الأولى.', few: 'في هذا الملف # صفحات. نقرأ هنا الصفحة الأولى.', other: 'في هذا الملف # صفحة. نقرأ هنا الصفحة الأولى.' } })}</p>}
      {text && <p className="q-problem label" role="alert">{say(text[0], text[1])}</p>}
      <div className="ak-row q-go">
        <Button kind="primary" disabled={none} onClick={onRead}>{problem && !none ? say('Try again', 'إعادة المحاولة') : say('Read this invoice', 'قراءة هذه الفاتورة')}</Button>
        <Button onClick={onOther}>{say('Another invoice', 'فاتورة أخرى')}</Button>
      </div>
      {guest && !(text && none) && <p className="small ak-soft"><Readings guest={{ ...guest, samples_only: false }} /></p>}
    </section>
  );
}

// ---------------------------------------------------------------- 3. wait
function Reading({ since, done, onCancel }: { since: number; done?: boolean; onCancel: () => void }) {
  const say = useSay();
  return (
    <section className="q t-reading">
      <div className="t-digit"><Digit rock chosen={done ? say('6', '7') : undefined} /></div>
      <ReadingProgress since={since} done={done}>{(seconds) => (
        <div>
          <h1 className="q-title" tabIndex={-1}>{done ? say('Read twice', 'قُرئت مرّتين') : say('Akeed is reading the invoice twice', 'أكيد يقرأ الفاتورة مرّتين')}</h1>
          <p className="body" role="status">{!done && seconds >= 15 && say('Some invoices take up to a minute and a half.', 'بعض الفواتير تحتاج إلى دقيقة ونصف.')}</p>
        </div>
      )}</ReadingProgress>
      {!done && <div className="q-go"><Button kind="quiet" onClick={onCancel}>{say('Cancel', 'إلغاء')}</Button></div>}
    </section>
  );
}

// ---------------------------------------------------------------- 4. questions, and the entry
function Left({ open }: { open: number }) {
  const lang = useLang();
  return <p className="label ak-doubt-text">{plural(lang, open, { en: ['One question', '# questions left'], ar: { one: 'سؤال واحد', two: 'بقي سؤالان', few: 'بقيت # أسئلة', other: 'بقي # سؤالاً' } })}</p>;
}

function Entry({ work, asked, onEdit, onOther }: { work: Work; asked: boolean; onEdit: () => void; onOther: () => void }) {
  const say = useSay(), lang = useLang(), [file, setFile] = useState<'making' | 'done' | 'problem'>(), { values } = work.state;
  const excel = async () => {
    setFile('making');
    try { const { makeExcel, download } = await import('../excel'); download(await makeExcel([values], lang), `Akeed ${values.date ?? ''}.xlsx`); setFile('done'); } catch { setFile('problem'); }
  };
  return (
    <section className="q t-entry">
      <Line state="sure" height={44} weight={9} />
      <div>
        <h1 className="q-title" tabIndex={-1}>{asked ? say('Done. This is the entry.', 'تمّت. هذا هو القيد.') : say('Nothing to ask: the sums fit', 'لا أسئلة: الحساب متطابق')}</h1>
        <p className="body">{say('Please compare it with the photo. Akeed can be wrong without noticing.', 'قارنه مع الصورة من فضلك. قد يخطئ أكيد دون أن ينتبه.')}</p>
      </div>
      <InvoiceSheet invoice={sheetOf(values)} />
      <div className="ak-row q-go">
        <Button kind="primary" icon="excel" busy={file === 'making'} onClick={excel}>{say('Download as Excel', 'تنزيل Excel')}</Button>
        <Button icon="edit" onClick={onEdit}>{say('Edit', 'تعديل')}</Button>
      </div>
      <p className="small" role="status">{file === 'done' ? say('The file is in your downloads.', 'الملف في التنزيلات.') : file === 'problem' ? say('The file could not be made. Please try again.', 'لم نتمكّن من تحضير الملف. حاول من جديد من فضلك.') : ''}</p>
      <div className="t-next"><p className="lead">{say('Nothing of this is saved.', 'لم يُحفظ شيء من هذا.')}</p><div className="ak-row"><Button href={`/${lang}/sign-up/`}>{say('Create an account to keep your invoices', 'إنشاء حساب لحفظ فواتيرك')}</Button><Button kind="quiet" onClick={onOther}>{say('Try another invoice', 'تجربة فاتورة أخرى')}</Button></div></div>
    </section>
  );
}
