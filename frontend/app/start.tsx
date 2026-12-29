import { Logo } from './ui/base';
import { LANG_SCRIPT } from './ui/site';

export const meta = () => [{ title: 'أكيد · Akeed' }];

/** The address without a language. The script goes on to the saved one; without scripts there are two links. */
export default function Start() {
  return (
    <main className="ak-missing">
      <script dangerouslySetInnerHTML={{ __html: LANG_SCRIPT }} />
      <div className="ak-nojs"><Logo height={64} /><p className="ak-row lead"><a href="/ar/">العربية</a><a href="/en/" lang="en">English</a></p></div>
    </main>
  );
}
