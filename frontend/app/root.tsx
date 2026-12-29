import type { ReactNode } from 'react';
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, useLocation, useRouteError } from 'react-router';
import Missing, { Fallen } from './missing';
import './ui/tokens.css';
import './ui/akeed.css';
import { LangProvider, useSay } from './ui/core';
import { FIRST_SCRIPT } from './ui/site';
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
  const say = useSay(), error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <Missing />;
  return <Fallen page={say('Akeed: the page stopped working', 'أكيد: توقّفت الصفحة عن العمل')} text={say('The page stopped working.\nYour saved invoices are safe.', 'توقّفت الصفحة عن العمل.\nفواتيرك المحفوظة بأمان.')} />;
}
