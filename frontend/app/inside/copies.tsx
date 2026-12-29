import { useEffect, useState } from 'react';
import { getInvoice, type ApiError, type Invoice } from '../api';
import { Button, Line, Notice } from '../ui/base';
import { longDate, useLang, useSay } from '../ui/core';
import { InvoiceSheet, PhotoView, sheetOf } from '../ui/invoice';
import { usePicture } from './shop';

/** The same paper photographed twice must not be counted twice. Comes before every other question. */
export function Copies({ invoice, busy, onSame, onOther, onGone }: { invoice: Invoice; busy: boolean; onSame: () => void; onOther: (id: number) => void; onGone: () => void }) {
  const say = useSay(), lang = useLang(), id = invoice.possible_duplicate_of[0]!, [other, setOther] = useState<Invoice>(), [problem, setProblem] = useState(false);
  const picture = usePicture(other?.has_photo ? id : undefined);
  const load = () => { setProblem(false); getInvoice(id).then(setOther, (e: ApiError) => (e.code === 'not_found' ? onGone() : setProblem(true))); };
  useEffect(load, [id]);
  return (
    <section className="q">
      <Line state="doubt" height={44} weight={7} />
      <div>
        <h1 className="q-title" tabIndex={-1}>{say('Is this the same invoice?', 'هل هذه هي الفاتورة نفسها؟')}</h1>
        <p className="body">{say('The total is the same, and so is the number, or the supplier and the day.', 'المجموع نفسه، وكذلك الرقم، أو المورّد والتاريخ.')}</p>
      </div>
      {problem && <Notice tone="problem" title={say('The other invoice did not load', 'لم تُحمّل الفاتورة الأخرى')} action={{ label: say('Try again', 'إعادة المحاولة'), onClick: load }} />}
      {other && <>
        <InvoiceSheet mode="compare" invoice={sheetOf(invoice.values)} other={sheetOf(other.values)} />
        <div className="s-other">
          <p className="label">{other.status === 'approved' && other.approved_at ? say(`The other one, approved on ${longDate(other.approved_at.slice(0, 10), lang)}`, `الأخرى، سُجّلت في ${longDate(other.approved_at.slice(0, 10), lang)}`) : say(`The other one, added on ${longDate(other.created_at.slice(0, 10), lang)}`, `الأخرى، أُضيفت في ${longDate(other.created_at.slice(0, 10), lang)}`)}</p>
          <PhotoView src={picture?.url} state={picture ? 'shown' : !other.has_photo ? 'deleted' : picture === null ? 'problem' : 'loading'} alt={say('The other invoice', 'الفاتورة الأخرى')} width={picture?.width ?? 1} height={picture?.height ?? 1} />
        </div>
        <div className="ak-row q-go">
          <Button kind="primary" onClick={onSame}>{say('Yes, delete this one', 'نعم، احذف هذه')}</Button>
          <Button busy={busy} onClick={() => onOther(id)}>{say('No, keep both', 'لا، احتفظ بالاثنتين')}</Button>
        </div>
      </>}
    </section>
  );
}
