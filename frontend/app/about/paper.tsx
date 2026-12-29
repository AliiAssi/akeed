import type { ReactNode } from 'react';
import { CONTACT } from '../contact';
import { longDate, useLang, useSay } from '../ui/core';
import { SiteFrame } from '../ui/site';
import './about.css';

export interface Part { id: string; title: string; text: ReactNode }
export interface PaperProps { path: string; title: string; lead: string; /** 2026-12-30 */ changed: string; parts: Part[]; /** why somebody would write to us */ writeTo: string }
/** Privacy and terms: one column to read, and beside it on a laptop the list of its parts. */
export function Paper({ path, title, lead, changed, parts, writeTo }: PaperProps) {
  const say = useSay(), lang = useLang();
  const all = CONTACT ? [...parts, { id: 'contact', title: say('Write to us', 'راسلنا'), text: <p>{writeTo} <a href={`mailto:${CONTACT}`} dir="ltr">{CONTACT}</a></p> }] : parts;
  return (
    <SiteFrame path={path} field={<section className="b-top"><h1 className="display">{title}</h1><p className="lead">{lead}</p><p className="small b-changed">{say('Last changed on', 'آخر تعديل في')} {longDate(changed, lang)}</p></section>}>
      <div className="b-paper">
        <nav className="b-parts label" aria-label={say('On this page', 'في هذه الصفحة')}>{all.map((p) => <a key={p.id} href={`#${p.id}`}>{p.title}</a>)}</nav>
        <div className="b-text body">{all.map((p) => <section key={p.id} id={p.id}><h2 className="title">{p.title}</h2>{p.text}</section>)}</div>
      </div>
    </SiteFrame>
  );
}
