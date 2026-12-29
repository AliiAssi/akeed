import { useState } from 'react';
import { DoubtMark, Icon, Line } from '../ui/base';
import { formatNumber, same, times, useLang, useSay } from '../ui/core';
import { DIGITS } from '../ui/shapes';

/** 4. Three lines of different height. The more often it happens, the bigger the line. */
export function Reasons() {
  const say = useSay();
  return (
    <section className="h-reasons" aria-labelledby="reasons">
      <h2 id="reasons" className="heading">{say('When does Akeed ask?', 'متى يسألك أكيد؟')}</h2>
      <Reason size="l" open title={say('Two readings that differ', 'قراءتان مختلفتان')} text={say('The first reading says 6, the second says 9.', 'القراءة الأولى تقول 7، والثانية تقول 8.')}><TwoDigits /></Reason>
      <Reason size="m" title={say('Sums that do not fit', 'حساب لا يتطابق')} text={say('The lines, the VAT and the total must agree.', 'يجب أن تتطابق الأسطر والضريبة والمجموع.')}><SumCheck /></Reason>
      <Reason size="s" title={say('A number it cannot read', 'رقم لا يُقرأ')} text={say('It leaves the place empty and asks.', 'يترك المكان فارغاً ويسأل.')}>
        <p className="ak-sum number-l" dir="ltr"><span>12</span><i>×</i><DoubtMark reason={say('not read', 'لم يُقرأ')}><span className="h-empty" /></DoubtMark><i>=</i><span>96.00</span></p>
      </Reason>
      <p className="lead h-reasons-honest">{say('It can still be wrong without noticing. That is why a person approves every invoice.', 'قد يخطئ من دون أن ينتبه. لذلك يوافق شخص على كل فاتورة.')}</p>
    </section>
  );
}
function Reason({ size, open, title, text, children }: { size: 'l' | 'm' | 's'; open?: boolean; title: string; text: string; children: React.ReactNode }) {
  return (
    <details className={`h-reason h-reason--${size}`} open={open}>
      <summary><h3>{title}</h3><Icon name="down" size={32} /></summary>
      <div className="h-reason-in"><p className="lead">{text}</p><div>{children}</div></div>
    </details>
  );
}
function TwoDigits() {
  const d = DIGITS[useLang() === 'ar' ? '7' : '6']!.d;
  return <svg className="h-two-digits" viewBox="-420 -400 840 800" aria-hidden="true"><path d={d} className="is-first" /><path d={d} transform="rotate(180)" className="is-second" /></svg>;
}
/** The visitor changes the quantity; the line says at once whether it fits. */
function SumCheck() {
  const say = useSay(), [n, set] = useState(3), price = '4.25', total = '17', makes = times(String(n), price), fits = same(makes, total);
  return (
    <div className="h-check">
      <div className="ak-sum number-l" dir="ltr">
        <span className="h-check-n ak-js"><button type="button" className="ak-iconbtn" aria-label={say('One less', 'أنقص واحداً')} aria-disabled={n === 1} onClick={() => set(Math.max(1, n - 1))}><Icon name="minus" /></button></span>
        <span className="h-check-v">{n}</span>
        <span className="h-check-n ak-js"><button type="button" className="ak-iconbtn" aria-label={say('One more', 'أضف واحداً')} aria-disabled={n === 9} onClick={() => set(Math.min(9, n + 1))}><Icon name="plus" /></button></span>
        <i>×</i><span>{formatNumber(price)}</span><i>=</i><span>{formatNumber(total)}</span>
      </div>
      <Line state={fits ? 'sure' : 'doubt'} height={30} weight={6} />
      <p className={`body ${fits ? '' : 'ak-doubt-text'}`} role="status">{fits ? say('It fits.', 'الحساب صحيح.') : <><bdi dir="ltr">{n} × {formatNumber(price)}</bdi>{say(' makes ', ' يساوي ')}<bdi dir="ltr">{formatNumber(makes)}</bdi>{say('. Akeed asks.', '. هنا يسأل أكيد.')}</>}</p>
    </div>
  );
}
