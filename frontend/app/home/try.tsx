import { useState } from 'react';
import { Button, Money } from '../ui/base';
import { formatNumber, useLang, useMotion, useSay } from '../ui/core';
import { PHOTO, SAMPLES, type Sample } from './samples';

/** 6. The three samples, in a row that runs off the edge. The photo dissolves into what Akeed read. */
export function ThreeToTry() {
  const say = useSay();
  return (
    <section className="h-try" aria-labelledby="samples">
      <h2 id="samples" className="title">{say('Three invoices to try', 'ثلاث فواتير للتجربة')}</h2>
      <ul className="h-try-row">{SAMPLES.map((s) => <li key={s.id}><OneToTry sample={s} /></li>)}</ul>
    </section>
  );
}
function OneToTry({ sample: { id, photo, invoice: v } }: { sample: Sample }) {
  const say = useSay(), lang = useLang(), m = useMotion(), [values, show] = useState(false);
  const alt = [say('An invoice in Arabic, with Arabic digits', 'فاتورة بالعربية وبأرقام عربية'), say('An invoice in English, with a discount', 'فاتورة بالإنكليزية، فيها حسم'), say('An invoice in both languages', 'فاتورة باللغتين')][id - 1];
  const paper = <img src={photo} alt={alt} {...PHOTO} loading="lazy" draggable={false} />;
  const read = (
    <div className="h-try-read">
      <p className="heading"><bdi>{v.supplier}</bdi></p><p className="small"><bdi dir="ltr">{v.date}</bdi></p>
      <ul className="small">{v.lines.map((l) => <li key={l.name}><bdi>{l.name}</bdi><bdi dir="ltr">{l.quantity} × {formatNumber(l.price)}{l.discount && ` − ${formatNumber(l.discount)}`}</bdi></li>)}</ul>
      <Money value={v.total} size="l" />
    </div>
  );
  return (
    <>
      <div className="h-try-photo" onPointerEnter={(e) => e.pointerType === 'mouse' && show(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && show(false)}>
        {m ? <m.PixelSwap trigger="none" active={values} aspectRatio="960 / 1240" pixelSize={26} duration={900} firstContent={paper} secondContent={read} /> : values ? read : paper}
      </div>
      <p className="ak-row h-try-act">
        <Button kind="secondary" href={`/${lang}/try/?sample=${id}`}>{say('Try this one', 'جرّب هذه')}</Button>
        <span className="ak-js"><Button kind="quiet" aria-pressed={values} onClick={() => show(!values)}>{values ? say('Show the photo', 'إظهار الصورة') : say('Show the values', 'إظهار القيم')}</Button></span>
      </p>
    </>
  );
}
