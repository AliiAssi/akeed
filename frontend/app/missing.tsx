import { Button } from './ui/base';
import { useLang, useSay } from './ui/core';
import { Digit } from './ui/digit';
import { SiteFrame } from './ui/site';

/** No page at this address. The build makes a 404.html of it, for each language. */
export default function Missing() {
  const say = useSay();
  return <Fallen page={say('Akeed: no page here', 'أكيد: لا توجد صفحة هنا')} text={say('We read this address twice.\nThere is no page here.', 'قرأنا هذا العنوان مرّتين.\nلا توجد صفحة هنا.')} />;
}

export function Fallen({ page, text }: { page: string; text: string }) {
  const say = useSay(), lang = useLang();
  return (
    <SiteFrame field={
      <div className="ak-missing">
        <title>{page}</title>
        <Digit rock />
        <h1 className="display">{text}</h1>
        <Button kind="primary" href={`/${lang}/`}>{say('Home page', 'الصفحة الرئيسية')}</Button>
      </div>
    } />
  );
}
