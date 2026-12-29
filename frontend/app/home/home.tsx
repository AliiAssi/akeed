import type { ReactNode } from 'react';
import { Button, Icon } from '../ui/base';
import { useLang, useMotion, useSay } from '../ui/core';
import { Digit, READINGS } from '../ui/digit';
import { InvoiceDots } from '../ui/frames';
import { SiteFrame } from '../ui/site';
import './home.css';
import { Question } from './question';
import { Reasons } from './reasons';
import { Story } from './story';
import { ThreeToTry } from './try';
import { TwoPeople } from './two';

const ADDRESS = 'https://akeed.pages.dev';
export function meta({ location }: { location: { pathname: string } }) {
  const ar = !location.pathname.startsWith('/en');
  const title = ar ? 'أكيد: يقرأ فواتير المورّدين، ويسأل عندما لا يكون الرقم واضحاً' : 'Akeed: reads supplier invoices, asks when a number is not clear';
  const text = ar ? 'يقرأ أكيد فواتير مورّديك الورقية ويحوّلها إلى قيود محاسبية مرتّبة. وعندما لا يكون الرقم واضحاً، يسألك بدل أن يخمّن.' : 'Akeed reads the paper invoices of your suppliers into clean accounting entries. When a number is not clear, it asks you instead of guessing.';
  const page = (lang: string) => `${ADDRESS}/${lang}/`;
  return [
    { title }, { name: 'description', content: text }, { property: 'og:title', content: title }, { property: 'og:description', content: text },
    { tagName: 'link', rel: 'canonical', href: page(ar ? 'ar' : 'en') },
    { tagName: 'link', rel: 'alternate', hrefLang: 'ar', href: page('ar') }, { tagName: 'link', rel: 'alternate', hrefLang: 'en', href: page('en') }, { tagName: 'link', rel: 'alternate', hrefLang: 'x-default', href: `${ADDRESS}/` },
  ];
}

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

/** 7. One square for each test invoice. All empty until the test has run. */
function Hundred() {
  const say = useSay(), lang = useLang();
  return (
    <section className="h-hundred" aria-labelledby="hundred">
      <InvoiceDots kind="test" groups={[{ kind: 'none', count: 100 }]} label={say('100 test invoices, none measured yet', '100 فاتورة اختبار، لم تُقَس أي منها بعد')} />
      <div>
        <h2 id="hundred" className="title">{say('A hundred squares', 'مئة مربّع')}</h2>
        <p className="lead">{say('We test Akeed on 100 computer-made public invoices and show its mistakes too. Not measured yet.', 'نختبر أكيد على 100 فاتورة عامة مصنوعة بالكمبيوتر، ونعرض أخطاءه أيضاً. لم نقِس بعد.')}</p>
        <Button kind="quiet" href={`/${lang}/accuracy/`}>{say('What we will measure', 'ما الذي سنقيسه')}</Button>
      </div>
    </section>
  );
}

/** 8. Limits first, then questions. */
function DoesNot() {
  const say = useSay();
  const questions: [string, ReactNode][] = [
    [say('Does it read handwriting?', 'هل يقرأ خطّ اليد؟'), say('We have not tested that yet. Try it with your own invoice and check the result.', 'لم نختبر ذلك بعد. جرّبه على فاتورتك وتأكّد من النتيجة.')],
    [say('What can I send?', 'ماذا يمكنني أن أرسل؟'), say('A photo or a PDF. One page for each invoice.', 'صورة أو ملف PDF. صفحة واحدة لكل فاتورة.')],
    [say('Who sees my invoices?', 'من يرى فواتيري؟'), say('You, the accountants you choose, and the services that help us read and store them. The privacy page names them.', 'أنت، والمحاسبون الذين تختارهم، والخدمات التي تساعدنا على قراءتها وحفظها. تجد أسماءها في صفحة الخصوصية.')],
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
