import { useState } from 'react';
import { Button, Line } from '../ui/base';
import { formatNumber, same, times, useLang, useSay } from '../ui/core';
import { Digit, DigitAnswers } from '../ui/digit';

const PUZZLE = { en: { price: '4.5', total: '27', right: '6' }, ar: { price: '3.25', total: '26', right: '8' } };

/** 1. The visitor does Akeed's whole job in one tap. */
export function Question() {
  const say = useSay(), lang = useLang(), { price, total, right } = PUZZLE[lang];
  const [chosen, setChosen] = useState<string>(), [near, setNear] = useState<string>();
  const fits = !!chosen && same(times(chosen, price), total);
  const sum = (digit: string) => <bdi dir="ltr">{digit} × {formatNumber(price)} = {formatNumber(times(digit, price))}</bdi>;
  return (
    <section className="h-question">
      <h1 className="display">{say('Is this a 6 or a 9?', 'هذه ٧ أم ٨؟')}</h1>
      <p className="lead">{say('Akeed reads the paper invoices of your suppliers into clean accounting entries. When a number is not clear, it asks you instead of guessing.', 'يقرأ أكيد فواتير مورّديك الورقية ويحوّلها إلى قيود محاسبية مرتّبة. وعندما لا يكون الرقم واضحاً، يسألك بدل أن يخمّن.')}</p>
      <div className="h-question-digit"><Digit chosen={chosen} near={near} rock /></div>
      <Line state={fits ? 'sure' : 'doubt'} height={56} weight={12} className="h-question-line" />
      <div className="h-question-try">
        <div className="h-question-sum">
          <p className="label">{say('Rice, 5 kg', 'أرز 5 كلغ')}</p>
          <p className="ak-sum title" dir="ltr">
            {chosen ? <b>{chosen}</b> : <><span className="ak-q ak-js" role="img" aria-label={say('not clear', 'غير واضح')}>{say('?', '؟')}</span><b className="ak-nojs">{right}</b></>}
            <i>×</i><span>{formatNumber(price)}</span><i>=</i><span>{formatNumber(total)}</span>
          </p>
        </div>
        <div className="h-question-answers ak-js"><DigitAnswers value={chosen} onChange={setChosen} onNear={setNear} /></div>
        <p className="body h-question-why" role="status">
          {!chosen ? <span className="ak-nojs">{sum(right)}{say('. It fits.', '. الحساب صحيح.')}</span>
            : fits ? <>{sum(chosen)}{say('. It fits. That is all you had to do.', '. الحساب صحيح. هذا كل المطلوب منك.')}</>
              : <>{sum(chosen)}{say(', but the invoice says ', '، لكن المكتوب ')}<bdi dir="ltr">{formatNumber(total)}</bdi>{say('. Akeed would show you this and ask again.', '. سيُريك أكيد ذلك ويسألك من جديد.')}</>}
        </p>
      </div>
      <p className="ak-row h-question-go"><Button kind="primary" href={`/${lang}/try/`}>{say('Try it, no account needed', 'جرّبه، بلا حساب')}</Button><Button kind="quiet" href={`/${lang}/sign-up/`}>{say('Create an account', 'إنشاء حساب')}</Button></p>
    </section>
  );
}
