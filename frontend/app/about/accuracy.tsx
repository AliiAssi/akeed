import { publicMeta } from '../meta';
import { Line } from '../ui/base';
import { longDate, useLang, useSay } from '../ui/core';
import { InvoiceDots } from '../ui/frames';
import { SiteFrame } from '../ui/site';
import './about.css';
import { ofHundred, result, squares, type Result } from './result';

export const meta = publicMeta('accuracy/',
  ['How often is Akeed right?', 'We test Akeed on 100 invoices and publish the result, mistakes included.'],
  ['كم مرّة يصيب أكيد؟', 'نختبر أكيد على 100 فاتورة، وننشر النتيجة مع الأخطاء.']);

export default function Page() { return <Accuracy {...result} />; }

/** One square for each invoice of the test. */
export function Accuracy({ date, unmarked }: Result) {
  const say = useSay(), lang = useLang(), tested = date !== null && unmarked !== null;
  const title = say('Wrong numbers that Akeed did not mark', 'أرقام خاطئة لم ينتبه إليها أكيد'), words = tested ? say('In ', 'في ') + ofHundred(lang, unmarked) : say('To measure', 'لم يُقَس بعد');
  return (
    <SiteFrame path="accuracy/" field={
      <section className="b-top">
        <h1 className="display">{say('How often is it right?', 'كم مرّة يصيب؟')}</h1>
        <p className="lead">{tested ? say(`We test on 100 invoices and show the mistakes too. Last test: ${longDate(date, lang)}.`, `نختبر على 100 فاتورة، ونعرض الأخطاء أيضاً. آخر اختبار: ${longDate(date, lang)}.`)
          : say('We test on 100 invoices and publish the result, mistakes included. The final test has not been run yet, so the squares are empty.', 'نختبر على 100 فاتورة، وننشر النتيجة مع الأخطاء. لم نُجرِ الاختبار النهائي بعد، لذلك المربّعات فارغة.')}</p>
        <Line state={tested ? 'sure' : 'doubt'} height={56} weight={8} />
      </section>
    }>
      <section className="b-hundred">
        <h2 className="title">{title}</h2>
        <p className="lead ak-soft">{words}</p>
        <InvoiceDots kind="test" label={`${title}: ${words}`} groups={squares(unmarked)} />
        <p className="body"><b>{say('How we test:', 'كيف نختبر:')}</b> {say('with 100 computer-made public invoices, checked by script and reviewed with AI. It is a small test.', 'بـ100 فاتورة عامة مصنوعة بالكمبيوتر، فُحصت ببرنامج وراجعناها بمساعدة الذكاء الاصطناعي. إنه اختبار صغير.')} {say('Source:', 'المصدر:')} <a href="https://huggingface.co/datasets/KhalfounMehdi/arabic-latin-invoices-synthetic"><bdi dir="ltr">KhalfounMehdi, arabic-latin-invoices-synthetic</bdi></a>{say(', licence', '، برخصة')} <a href="https://creativecommons.org/licenses/by/4.0/"><bdi dir="ltr">CC BY 4.0</bdi></a>.</p>
      </section>
    </SiteFrame>
  );
}
