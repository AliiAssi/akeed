import { CONTACT } from '../contact';
import { publicMeta } from '../meta';
import { useSay } from '../ui/core';
import { Paper } from './paper';

export const meta = publicMeta('privacy/',
  ['Akeed: what we do with your data', 'What Akeed keeps, who sees your invoices, and how to delete them.'],
  ['أكيد: ماذا نفعل ببياناتك', 'ما يحتفظ به أكيد، ومن يرى فواتيرك، وكيف تحذفها.']);

/** Everything here must be true. When something changes, this page and its date change too. */
export default function Privacy() {
  const say = useSay();
  return (
    <Paper path="privacy/" changed="2026-12-30" title={say('What we do with your data', 'ماذا نفعل ببياناتك')}
      lead={say('We keep your invoices so that you can use them. We do not sell your data, and there are no ads.', 'نحتفظ بفواتيرك لكي تستخدمها أنت. لا نبيع بياناتك، ولا إعلانات لدينا.')}
      writeTo={say('To see, correct or delete what we keep about you, write to', 'لترى ما نحتفظ به عنك أو تصحّحه أو تحذفه، راسلنا على')}
      parts={[
        { id: 'keep', title: say('What we keep', 'ما نحتفظ به'), text: <>
          <ul className="b-list">
            <li><b>{say('Your account.', 'حسابك.')}</b> {say('Your name, your email, whether you are a shop or an accountant, and the shop’s name. A password is kept only as a code that cannot be turned back into it.', 'اسمك وبريدك، وهل أنت صاحب محل أم محاسب، واسم المحل. نحفظ كلمة السر كرمز لا يمكن استرجاعها منه.')}</li>
            <li><b>{say('Your invoices.', 'فواتيرك.')}</b> {say('The photo, the numbers with your corrections, and who sent and approved it and when. We also keep what Akeed read first, to count how often it is wrong.', 'الصورة، والأرقام مع تصحيحاتك، ومن أرسلها ومن سجّلها ومتى. ونحتفظ أيضاً بما قرأه أكيد أولاً، لنحصي كم مرّة يخطئ.')}</li>
            <li><b>{say('Not what is hidden in a photo.', 'لا نحتفظ بما هو مخفي في الصورة.')}</b> {say('A phone can hide the place, the time and its model inside a photo. We remove them.', 'قد يخفي الهاتف داخل الصورة المكان والوقت ونوع الجهاز. نحذفها.')}</li>
          </ul>
          <p>{say('Our hosting company stores all this in Eastern Europe.', 'تحفظ شركة الاستضافة كل ذلك في أوروبا الشرقية.')}</p>
        </> },
        { id: 'who', title: say('Who sees your invoices', 'من يرى فواتيرك'), text: (
          <p>{say('You, the accountants you add, and the services that help us read and store them. You can remove an accountant at any time. If you are an accountant, the shop that adds you sees your name and your email.', 'أنت، والمحاسبون الذين تضيفهم، والخدمات التي تساعدنا على قراءتها وحفظها. يمكنك إزالة أي محاسب في أي وقت. وإذا كنت محاسباً، يرى المحل الذي يضيفك اسمك وبريدك.')}</p>
        ) },
        { id: 'try', title: say('If you only try it', 'إذا كنت تجرّبه فقط'), text: (
          <p>{say('Akeed does not keep your photo or its numbers. To count your free reads, we keep a code made from your browser and your internet address. It is different every day, and old codes are deleted.', 'لا يحتفظ أكيد بصورتك ولا بأرقامها. ولنحصي قراءاتك المجانية، نحتفظ برمز مصنوع من متصفّحك وعنوانك على الإنترنت. يختلف الرمز كل يوم، وتُحذف الرموز القديمة.')}</p>
        ) },
        { id: 'google', title: say('If you sign in with Google', 'إذا دخلت بحساب Google'), text: (
          <p>{say('We keep only your name, your email and your account number at Google, and use them only for your account. Google sees that you open the pages to sign in and to sign up, because the button comes from Google.', 'نحتفظ فقط باسمك وبريدك ورقم حسابك لدى Google، ونستخدمها لحسابك فقط. وتعرف Google أنك فتحت صفحتَي الدخول وإنشاء الحساب، لأن الزر يأتي منها.')}</p>
        ) },
        { id: 'device', title: say('What stays on your device', 'ما يبقى على جهازك'), text: (
          <p>{say('Your sign-in for 30 days, your language and colours, the month you looked at, the code for the free reads, and the photos that are not sent yet. Akeed sets no cookies. Google’s button may set its own.', 'دخولك لمدة 30 يوماً، ولغتك وألوانك، والشهر الذي كنت تنظر إليه، ورمز القراءات المجانية، والصور التي لم تُرسل بعد. لا يستخدم أكيد ملفات تعريف الارتباط (cookies)، وقد يستخدم زر Google ملفاته الخاصة.')}</p>
        ) },
        { id: 'delete', title: say('How to delete', 'كيف تحذف'), text: <>
          <p>{say('No invoice or photo is deleted on its own. They stay until you delete them from Akeed.', 'لا تُحذف أي فاتورة أو صورة من تلقاء نفسها. تبقى حتى تحذفها أنت من أكيد.')}</p>
          <ul className="b-list">
            <li><b>{say('A photo:', 'صورة:')}</b> {say('at any time after it has been read. The numbers stay.', 'في أي وقت بعد قراءتها. تبقى الأرقام.')}</li>
            <li><b>{say('An invoice:', 'فاتورة:')}</b> {say('at any time before it is approved. After that, reopen it first. Its photo and numbers go with it.', 'في أي وقت قبل تسجيلها. وبعد ذلك، أعد فتحها أولاً. تُحذف معها صورتها وأرقامها.')}</li>
            <li><b>{say('Your account:', 'حسابك:')}</b> {say('it stays too. You cannot delete it yourself yet.', 'يبقى أيضاً. لا يمكنك حذفه بنفسك بعد.')}{CONTACT && ' '}{CONTACT && say('Write to us and we do it.', 'راسلنا ونحن نحذفه.')}</li>
          </ul>
        </> },
      ]} />
  );
}
