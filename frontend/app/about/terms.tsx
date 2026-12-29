import { publicMeta } from '../meta';
import { useLang, useSay } from '../ui/core';
import { Paper } from './paper';

export const meta = publicMeta('terms/',
  ['Akeed: terms of use', 'Akeed reads, you decide. What Akeed does, what it cannot promise, and what you may send.'],
  ['أكيد: شروط الاستخدام', 'أكيد يقرأ، وأنت تقرّر. ما يفعله أكيد، وما لا يمكنه أن يعد به، وما يمكنك إرساله.']);

export default function Terms() {
  const say = useSay(), privacy = `/${useLang()}/privacy/`;
  return (
    <Paper path="terms/" changed="2026-12-30" title={say('Terms of use', 'شروط الاستخدام')}
      lead={say('Akeed reads, you decide. Check the numbers before you approve them.', 'أكيد يقرأ، وأنت تقرّر. راجع الأرقام قبل تسجيلها.')}
      writeTo={say('With a question about these terms, write to', 'إذا كان لديك سؤال عن هذه الشروط، راسلنا على')}
      parts={[
        { id: 'wrong', title: say('Akeed can be wrong', 'قد يخطئ أكيد'), text: <>
          <p>{say('Akeed marks the numbers it is not sure about. It can also read a number wrong and not notice. So compare the numbers with the paper before you approve them.', 'يضع أكيد علامة على الأرقام التي ليس متأكّداً منها. وقد يقرأ رقماً خطأً أيضاً من دون أن ينتبه. لذلك قارن الأرقام بالورقة قبل تسجيلها.')}</p>
          <p>{say('Whoever approves an invoice is responsible for its numbers. Keep the paper.', 'من يسجّل الفاتورة مسؤول عن أرقامها. احتفظ بالورقة.')}</p>
        </> },
        { id: 'advice', title: say('It is not an accountant', 'أكيد ليس محاسباً'), text: <p>{say('Akeed gives no accounting or tax advice, and it does not file your taxes.', 'لا يقدّم أكيد نصائح محاسبية أو ضريبية، ولا يقدّم تصاريحك الضريبية.')}</p> },
        { id: 'who', title: say('Who can use it', 'من يمكنه استخدامه'), text: <p>{say('Akeed is for people in Lebanon who are 18 or older.', 'أكيد للموجودين في لبنان ممّن بلغوا 18 سنة أو أكثر.')}</p> },
        { id: 'send', title: say('What you may send', 'ما يمكنك إرساله'), text: <p>{say('Only invoices that you are allowed to share, and nothing that must stay secret. Do not use Akeed to break the law or to harm somebody.', 'فقط الفواتير التي يحقّ لك مشاركتها، ولا شيء يجب أن يبقى سرّياً. لا تستخدم أكيد لمخالفة القانون أو إيذاء أحد.')}</p> },
        { id: 'account', title: say('Your account', 'حسابك'), text: <p>{say('Keep your password to yourself. Every accountant you add can see, change and approve all your invoices, so add only people you trust.', 'لا تعطِ كلمة السر لأحد. كل محاسب تضيفه يمكنه رؤية كل فواتيرك وتعديلها وتسجيلها، لذلك أضف فقط من تثق به.')}</p> },
        { id: 'yours', title: say('Your invoices stay yours', 'فواتيرك تبقى لك'), text: <p>{say('We claim no right over them.', 'لا ندّعي أي حق فيها.')} <a href={privacy}>{say('What we do with your data', 'ماذا نفعل ببياناتك')}</a></p> },
        { id: 'free', title: say('Free today', 'مجاني اليوم'), text: <p>{say('Akeed is free today. It can change, pause or end, and the price can change too. Download your months as Excel, so that you always have your own copy.', 'أكيد مجاني اليوم. قد يتغيّر أو يتوقّف لفترة أو ينتهي، وقد يتغيّر السعر أيضاً. نزّل أشهرك كملفات Excel، لتبقى لديك نسختك دائماً.')}</p> },
        { id: 'promise', title: say('What we cannot promise', 'ما لا يمكننا أن نعد به'), text: <p>{say('Akeed comes as it is. We cannot promise that it always works, or that every number is right. As far as the law allows, we are not liable for a loss that comes from a wrong number, from lost data, or from a time when Akeed does not work.', 'نقدّم أكيد كما هو. لا يمكننا أن نعد بأنه يعمل دائماً أو بأن كل رقم صحيح. وبقدر ما يسمح القانون، لا نتحمّل مسؤولية خسارة سببها رقم خاطئ أو ضياع بيانات أو توقّف أكيد عن العمل.')}</p> },
        { id: 'changes', title: say('When these terms change', 'عندما تتغيّر هذه الشروط'), text: <p>{say('We change this page and the date at its top.', 'نعدّل هذه الصفحة والتاريخ في أعلاها.')}</p> },
      ]} />
  );
}
