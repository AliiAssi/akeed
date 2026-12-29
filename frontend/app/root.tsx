import type { ReactNode } from 'react';
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, useLocation, useRouteError } from 'react-router';
import './ui/tokens.css';
import './ui/akeed.css';
import { Button } from './ui/base';
import { LangProvider, useLang, useSay } from './ui/core';
import { Digit } from './ui/digit';
import { FIRST_SCRIPT, SiteFrame } from './ui/site';
import titleFont from './ui/fonts/Kufam.woff2?url';

export const links = () => [
  { rel: 'preload', href: titleFont, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' as const },
  { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
];

export function Layout({ children }: { children: ReactNode }) {
  const lang = useLocation().pathname.startsWith('/en') ? 'en' : 'ar';
  return (
    // the script below adds a class and maybe a theme before React starts
    <html lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffb8d9" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#4a0a24" />
        <script dangerouslySetInnerHTML={{ __html: FIRST_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        <LangProvider value={lang}><div className="ak-root">{children}</div></LangProvider>
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

/** Shown before the scripts are there, at an address that is not one of the ready HTML files. */
export const HydrateFallback = () => null;

export function ErrorBoundary() {
  const say = useSay(), lang = useLang(), error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return (
    <SiteFrame>
      <title>{missing ? say('Akeed: no page here', 'أكيد: لا توجد صفحة هنا') : say('Akeed: the page stopped working', 'أكيد: توقّفت الصفحة عن العمل')}</title>
      <div className="ak-missing">
        <Digit rock />
        <h1 className="title">{missing ? say('We read this address twice. There is no page here.', 'قرأنا هذا العنوان مرّتين. لا توجد صفحة هنا.') : say('The page stopped working. Your saved invoices are safe.', 'توقّفت الصفحة عن العمل. فواتيرك المحفوظة بأمان.')}</h1>
        <Button kind="primary" href={`/${lang}/`}>{say('Home page', 'الصفحة الرئيسية')}</Button>
      </div>
    </SiteFrame>
  );
}
