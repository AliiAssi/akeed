import { useEffect, useRef, useState } from 'react';
import { googleClientId } from '../api';
import { useLang, useWidth } from '../ui/core';
import { useDark } from '../ui/site';

interface GoogleId {
  initialize(options: { client_id: string; callback: (answer: { credential: string }) => void }): void;
  renderButton(place: HTMLElement, look: Record<string, string | number>): void;
}
declare global { interface Window { google?: { accounts: { id: GoogleId } } } }

let loading: Promise<GoogleId | null> | undefined, tell: (token: string) => void = () => {};
/** Google's own script, only on the pages with its button. null: Google sign-in is off. */
async function load(lang: string) {
  const client_id = await googleClientId();
  if (!client_id) return null;
  await new Promise((onload, onerror) => document.head.append(Object.assign(document.createElement('script'), { src: `https://accounts.google.com/gsi/client?hl=${lang}`, async: true, onload, onerror })));
  const { id } = window.google!.accounts;
  id.initialize({ client_id, callback: ({ credential }) => tell(credential) });
  return id;
}

/** "Continue with Google". Google draws it and does not allow another look. `onOff`: it cannot be shown. */
export function GoogleButton({ onToken, onOff }: { onToken: (token: string) => void; onOff: () => void }) {
  const lang = useLang(), dark = useDark(), box = useRef<HTMLDivElement>(null), width = Math.min(400, useWidth(box)), [google, setGoogle] = useState<GoogleId>();
  useEffect(() => { tell = onToken; });
  useEffect(() => { (loading ??= load(lang)).then((id) => (id ? setGoogle(id) : onOff()), () => { loading = undefined; onOff(); }); }, []);
  useEffect(() => {
    if (!google || !width) return;
    const place = document.createElement('div');
    box.current!.replaceChildren(place);
    google.renderButton(place, { type: 'standard', theme: dark ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'pill', width, locale: lang });
  }, [google, width, dark, lang]);
  return <div ref={box} className="a-google" />;
}
