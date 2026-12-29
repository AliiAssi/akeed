import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Invoice } from '../api';
import { Button, Dialog } from '../ui/base';
import { useSay } from '../ui/core';
import { AppFrame, RecordList } from '../ui/frames';
import { InvoiceSheet, PhotoView, sheetOf } from '../ui/invoice';
import './desk.css';
import { nextOf, queueOf, useGo, useShop, type Picture } from './shop';

export interface BenchProps {
  id: number;
  photo: Picture | 'loading' | 'deleted' | 'problem';
  side: Ref<HTMLDivElement>;
  /** approved: it stands on pink */
  entry?: boolean;
  onBack: () => void;
  onApprove?: () => void;
  onEdit?: () => void;
  actions?: ReactNode;
  children: ReactNode;
}
/** The desk of an accountant: what is left, the photo, and the work. The hands can stay on the keyboard. */
export function Bench({ id, photo, side, entry, onBack, onApprove, onEdit, actions, children }: BenchProps) {
  const say = useSay(), go = useGo(), { shop, open, month, pictures } = useShop(), [help, setHelp] = useState(false), list = useRef<HTMLElement>(null);
  const queue = queueOf(open, month), at = queue.findIndex((i) => i.id === id), next = nextOf(queue, id);
  const to = (one?: { id: number }) => { if (one && one.id !== id) go(`invoices/${one.id}`, { replace: true }); };
  useEffect(() => { if (next?.has_photo) pictures.get(next.id).catch(() => { /* its own page says so */ }); }, [next?.id]);
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const press = (e: KeyboardEvent) => {
    if (document.querySelector('dialog[open]')) return;
    // held down, Enter would say yes to one invoice after the other
    if (e.key === 'Enter' && e.repeat) return e.preventDefault();
    // the place on the keyboard, not the letter: an Arabic keyboard writes ١
    const act = e.code === 'F1' ? () => setHelp(true) : e.code === 'F2' ? onEdit
      : e.altKey && e.code === 'ArrowDown' ? () => to(queue[at + 1]) : e.altKey && e.code === 'ArrowUp' ? () => to(queue[at - 1])
      : (e.ctrlKey || e.metaKey) && e.key === 'Enter' ? onApprove : undefined;
    if (act) { e.preventDefault(); if (!e.repeat) act(); return; }
    // 1, 2, 3 go to an answer, but only from inside the question. Enter then takes it
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1], here = document.activeElement, question = here?.closest('.d-ask');
    if (!n || !question || here!.matches('input') || e.altKey || e.ctrlKey || e.metaKey) return;
    const answer = question.querySelectorAll<HTMLElement>('.ak-choice-one, .q > .q-go .ak-btn')[Number(n) - 1];
    if (answer) { e.preventDefault(); answer.focus(); }
  };
  const latest = useRef(press);
  latest.current = press;
  useEffect(() => { const down = (e: KeyboardEvent) => latest.current(e); addEventListener('keydown', down); return () => removeEventListener('keydown', down); }, []);

  const { url, ...size } = typeof photo === 'string' ? { url: undefined, width: 1, height: 1 } : photo;
  return (
    <AppFrame kind="desk" className="s-one d-bench" title={shop?.name ?? ''} back={onBack}
      actions={<>{at >= 0 && <span className="label">{say(`${at + 1} of ${queue.length}`, `${at + 1} من ${queue.length}`)}</span>}<Button kind="quiet" size="control" icon="keyboard" onClick={() => setHelp(true)}>{say('Keys', 'المفاتيح')}</Button>{actions}</>}>
      <nav ref={list} className="d-queue" aria-label={say('Still to approve', 'بانتظار التسجيل')}>
        {queue.length ? <RecordList kind="queue" label={say('Invoices', 'الفواتير')} chosen={String(id)} onOpen={(one) => to({ id: Number(one) })} rows={queue.map(({ id: one, status, values: v }) => ({ id: String(one), supplier: v.supplier, total: v.total, currency: v.currency, status }))} />
          : open && <p className="small ak-soft">{say('Nothing left to check.', 'انتهت المراجعة.')}</p>}
      </nav>
      {/* the mouse on the photo does not take the keyboard away from the question */}
      <div className="d-photo" onMouseDown={(e) => e.preventDefault()}><PhotoView key={url} src={url} state={typeof photo === 'string' ? photo : 'shown'} alt={say('The invoice', 'الفاتورة')} width={size.width} height={size.height} kind="stage" desk /></div>
      <div ref={side} className={`d-side ${entry ? 'is-entry ak-site-field' : ''}`}>{children}</div>
      <Keys open={help} onClose={() => setHelp(false)} />
    </AppFrame>
  );
}

/** What was read, with a mark at each part that needs an answer. The one that is asked comes into view. */
export function Paper({ invoice: { values, flags }, asked, note }: { invoice: Invoice; asked?: string; /** what is said above it: then there is less room */ note?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current!.querySelector('[data-asked]')?.closest('li, p, div')?.scrollIntoView({ block: 'nearest' }); }, [asked, note]);
  return <div ref={box} className="d-paper" tabIndex={0} role="group" aria-label={useSay()('What Akeed read', 'ما قرأه أكيد')}><InvoiceSheet invoice={sheetOf(values)} doubts={flags.map((f) => f.part)} asked={asked} /></div>;
}

function Keys({ open, onClose }: { open: boolean; onClose: () => void }) {
  const say = useSay(), mac = /Mac/.test(navigator.platform);
  const keys: [string, string][] = [
    ['1  2  3', say('Go to an answer', 'الانتقال إلى جواب')], ['Enter', say('Take it. Then the next question comes', 'اختياره، ثم يأتي السؤال التالي')],
    [mac ? '⌘ Enter' : 'Ctrl Enter', say('Approve, and open the next invoice', 'تسجيل الفاتورة وفتح التالية')], [mac ? '⌥ ↓  ⌥ ↑' : 'Alt ↓  Alt ↑', say('Next or previous invoice', 'الفاتورة التالية أو السابقة')],
    ['F2', say('Edit', 'تعديل')], ['Esc', say('Leave without saving', 'الخروج دون حفظ')], [mac ? '⌥ Z' : 'Alt Z', say('Make the photo larger, or smaller', 'تكبير الصورة أو تصغيرها')], ['F1', say('This list', 'هذه القائمة')],
  ];
  return <Dialog title={say('Work without the mouse', 'العمل بلا فأرة')} open={open} onClose={onClose}><dl className="d-keys body">{keys.map(([key, does]) => <div key={key}><dt><kbd className="label" dir="ltr">{key}</kbd></dt><dd>{does}</dd></div>)}</dl></Dialog>;
}
