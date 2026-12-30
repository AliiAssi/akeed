import type { ReactNode } from 'react';
import { publicMeta } from '../meta';
import { Button, Icon } from '../ui/base';
import { plural, useLang, useMotion, useSay } from '../ui/core';
import { Digit, READINGS } from '../ui/digit';
import { InvoiceDots } from '../ui/frames';
import { SiteFrame } from '../ui/site';
import './home.css';
import { Question } from './question';
import { Reasons } from './reasons';
import { Story } from './story';
import { ThreeToTry } from './try';
import { TwoPeople } from './two';

export const meta = publicMeta('',
  ['Akeed: reads supplier invoices, asks when a number is not clear', 'Akeed reads the paper invoices of your suppliers into clean accounting entries. When a number is not clear, it asks you instead of guessing.'],
  ['أكيد: يقرأ فواتير المورّدين، ويسأل عندما لا يكون الرقم واضحاً', 'يقرأ أكيد فواتير مورّديك الورقية ويحوّلها إلى قيود محاسبية مرتّبة. وعندما لا يكون الرقم واضحاً، يسألك بدل أن يخمّن.']);

export default function Home() {
  return (
    <SiteFrame field={<Question />}>
      <Sentence />
      <Story />
      <Reasons />
      <TwoPeople />
      <ThreeToTry />
      <Hundred />
      <DoesNot />
      <End />
    </SiteFrame>
  );
}

/** 2. From blurred to clear while scrolling: the text does what the product does. */
function Sentence() {
  const say = useSay(), m = useMotion(), Tag = m?.ScrollReveal ?? 'h2';
  return <section className="h-sentence"><Tag>{say('A wrong number in your books costs more than a question. So when Akeed is not sure, it asks.', 'رقم خاطئ في دفاترك يكلّف أكثر من سؤال. لذلك، عندما لا يكون أكيد متأكّداً، يسأل.')}</Tag></section>;
}

/**
 * How many of the 100 test invoices had a wrong number that Akeed did not mark. Only from a final result in
 * ai/evaluation/final_results/, and only for the model that reads for our users.
 */
const UNMARKED = 1;

/** 7. One square for each test invoice. */
function Hundred() {
  const say = useSay(), lang = useLang();
  const last = plural(lang, UNMARKED, { en: ['Last result: wrong numbers that it did not mark in # of 100 invoices.', 'Last result: wrong numbers that it did not mark in # of 100 invoices.'],
    ar: { one: 'آخر نتيجة: أرقام خاطئة لم ينتبه إليها في فاتورة واحدة من 100.', two: 'آخر نتيجة: أرقام خاطئة لم ينتبه إليها في فاتورتين من 100.', few: 'آخر نتيجة: أرقام خاطئة لم ينتبه إليها في # فواتير من 100.', other: 'آخر نتيجة: أرقام خاطئة لم ينتبه إليها في # من 100 فاتورة.' } });
  return (
    <section className="h-hundred" aria-labelledby="hundred">
      <InvoiceDots kind="test" groups={[{ kind: 'missed', count: UNMARKED }, { kind: 'right', count: 100 - UNMARKED }]} label={last} />
      <div>
        <h2 id="hundred" className="title">{say('A hundred squares', 'مئة مربّع')}</h2>
        <p className="lead">{say('We test Akeed on 100 computer-made public invoices, checked by script and reviewed with AI, and show its mistakes too.', 'نختبر أكيد على 100 فاتورة عامة مصنوعة بالكمبيوتر، فُحصت ببرنامج وراجعناها بمساعدة الذكاء الاصطناعي، ونعرض أخطاءه أيضاً.')} {last}</p>
        <p className="small ak-soft">{say('Source:', 'المصدر:')} <a href="https://huggingface.co/datasets/KhalfounMehdi/arabic-latin-invoices-synthetic"><bdi dir="ltr">KhalfounMehdi, arabic-latin-invoices-synthetic</bdi></a>{say(', licence', '، برخصة')} <a href="https://creativecommons.org/licenses/by/4.0/"><bdi dir="ltr">CC BY 4.0</bdi></a></p>
      </div>
    </section>
  );
}

/** 8. Limits first, then questions. */
function DoesNot() {
  const say = useSay();
  const questions: [string, ReactNode][] = [
    [say('What can I send?', 'ماذا يمكنني أن أرسل؟'), say('A photo or a PDF. One page for each invoice.', 'صورة أو ملف PDF. صفحة واحدة لكل فاتورة.')],
    [say('Who sees my invoices?', 'من يرى فواتيري؟'), say('You, the accountants you choose, and the services that help us read and store them.', 'أنت، والمحاسبون الذين تختارهم، والخدمات التي تساعدنا على قراءتها وحفظها.')],
    [say('Can I delete a photo?', 'هل يمكنني حذف الصورة؟'), say('Yes, at any time.', 'نعم، في أي وقت.')],
  ];
  return (
    <section className="h-not">
      <h2 className="heading">{say('What Akeed doesn’t do', 'ما لا يفعله أكيد')}</h2>
      <ul className="h-not-lines">
        <li>{say('It does not file your taxes.', 'لا يقدّم تصاريحك الضريبية.')}</li>
        <li>{say('It does not replace your accounting software.', 'لا يحلّ محلّ برنامج المحاسبة.')}</li>
        <li>{say('It approves nothing on its own.', 'لا يسجّل شيئاً من تلقاء نفسه.')}</li>
      </ul>
      <div className="h-asked">
        <h2 className="heading">{say('Questions', 'أسئلة')}</h2>
        {questions.map(([q, a]) => <details key={q}><summary className="lead">{q}<Icon name="down" size={20} /></summary><p className="body">{a}</p></details>)}
      </div>
    </section>
  );
}

/** 9. The digit again, now upright and calm. */
function End() {
  const say = useSay(), lang = useLang();
  return (
    <section className="h-end ak-site-field">
      <Button kind="primary" href={`/${lang}/try/`}>{say('Try it, no account needed', 'جرّبه، بلا حساب')}</Button>
      <div className="h-end-digit"><Digit chosen={READINGS[lang].values[lang === 'ar' ? 1 : 0]} /></div>
    </section>
  );
}
