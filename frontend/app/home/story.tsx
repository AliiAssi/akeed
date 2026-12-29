import { useEffect, useRef, type RefObject } from 'react';
import { Line, Money, type LineState } from '../ui/base';
import { formatNumber, plus, times, useMotion, useSay } from '../ui/core';
import { useFlip } from '../ui/flip';
import { PHOTO, SAMPLES } from './samples';

const { photo, invoice } = SAMPLES[2], BEFORE = '340.2';

/** 3. One invoice from the counter to the month. The scene stays while four short texts pass. */
export function Story() {
  const say = useSay(), m = useMotion(), list = useRef<HTMLOListElement>(null), box = useRef<HTMLDivElement>(null);
  const [at, go] = useFlip(0, box, { duration: 0.9, stagger: 0.06 }), latest = useRef(go);
  latest.current = go;
  useEffect(() => {
    if (!m || !list.current) return;
    const c = m.gsap.context(() => {
      m.gsap.utils.toArray<HTMLElement>('.h-step').forEach((el, i) => {
        const here = () => queueMicrotask(() => latest.current(i + 1)); // after a reload GSAP calls this while React is still busy
        m.ScrollTrigger.create({ trigger: el, start: i ? 'top 45%' : 'top 75%', end: 'bottom 45%', onEnter: here, onEnterBack: here });
      });
    }, list);
    return () => c.revert();
  }, [m]);
  const steps = [
    [say('You photograph it.', 'تصوّرها.'), say('At the counter, with the phone you have.', 'على الصندوق، بالهاتف الذي معك.')],
    [say('Akeed reads it twice.', 'يقرأها أكيد مرّتين.'), say('If the two readings differ, or the sums do not fit, it knows.', 'إذا اختلفت القراءتان أو لم يتطابق الحساب، ينتبه.')],
    [say('One number needs you.', 'رقم واحد يحتاج إليك.'), say(<>6 × 4.25 is 25.50, but the paper says 27.50.</>, <><bdi dir="ltr">6 × 4.25</bdi> يساوي 25.50، لكن المكتوب 27.50.</>)],
    [say('It is in your month.', 'أصبحت ضمن شهرك.'), say('Your accountant downloads it as Excel.', 'ينزّلها المحاسب في ملف Excel.')],
  ];
  return (
    <section className="h-story" aria-labelledby="story">
      <h2 id="story" className="title">{say('Follow one invoice', 'تابع فاتورة واحدة')}</h2>
      <div className={`h-story-in ${m ? 'is-live' : ''}`}>
        <ol ref={list}>
          {steps.map(([title, text], i) => (
            <li key={i} className={`h-step ${at === i + 1 ? 'is-on' : ''}`}>
              <div className="h-step-words"><h3 className="title">{title}</h3><p className="lead">{text}</p></div>
              <Scene at={i + 1} />
            </li>
          ))}
        </ol>
        {m && <div className="h-story-stay"><div className="h-story-pin"><Scene at={at} box={box} /></div></div>}
      </div>
    </section>
  );
}

/** One picture of the story. home.css says where every part stands for each step. */
function Scene({ at, box }: { at: number; box?: RefObject<HTMLDivElement | null> }) {
  const say = useSay(), m = useMotion(), read: LineState = at > 1 ? 'sure' : 'ready';
  const month = at === 4 ? plus([BEFORE, invoice.total]) : BEFORE, odd = invoice.lines[1]!;
  return (
    <div ref={box} className="h-scene" data-at={at} aria-hidden="true">
      <img className="h-scene-photo" data-flip-id="photo" src={photo} alt="" {...PHOTO} loading="lazy" />
      <div className="h-scene-reads label"><p>{say('First reading', 'القراءة الأولى')}<Line state={read} height={16} /></p><p>{say('Second reading', 'القراءة الثانية')}<Line state={read} height={16} /></p></div>
      <div className="h-scene-ask label"><p><bdi dir="ltr">{odd.quantity} × {formatNumber(odd.price)} = {formatNumber(times(odd.quantity, odd.price))}</bdi></p><b>{say('The paper says 27.50', 'المكتوب 27.50')}</b></div>
      <div className="h-scene-month"><p className="label">{say('December 2026', 'كانون الأول 2026')}</p><p className="h-scene-sum">{m && box ? <m.Counter value={Number(month)} /> : <Money value={month} />}</p></div>
      {invoice.lines.map((l, i) => {
        const names = l.name.split(' · '), state: LineState = at === 4 ? 'sure' : at === 3 && i === 1 ? 'doubt' : 'ready';
        return (
          <div key={i} className={`h-scene-row ${i === 1 ? 'is-odd' : ''}`} style={{ '--i': i }}>
            <p>{say(names[0], names.at(-1))}</p>
            <Line state={state} height={24} />
          </div>
        );
      })}
      {invoice.lines.map((l, i) => <b key={i} className={`h-scene-n ${i === 1 ? 'is-odd' : ''}`} style={{ '--i': i }} data-flip-id={`n${i}`}>{formatNumber(l.total)}</b>)}
      <div className="h-scene-all"><p>{say('Karam Cleaning', 'كرم لمواد التنظيف')}</p><Line height={24} /><b>{formatNumber(invoice.total)}</b></div>
    </div>
  );
}
