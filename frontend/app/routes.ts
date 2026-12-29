import { index, route, type RouteConfig } from '@react-router/dev/routes';

export default [
  index('start.tsx'),
  route('ar', 'home/home.tsx', { id: 'home-ar' }),
  route('en', 'home/home.tsx', { id: 'home-en' }),
  route('ar/try', 'try/try.tsx', { id: 'try-ar' }),
  route('en/try', 'try/try.tsx', { id: 'try-en' }),
  route('ar/sign-in', 'account/sign-in.tsx', { id: 'sign-in-ar' }),
  route('en/sign-in', 'account/sign-in.tsx', { id: 'sign-in-en' }),
  route('ar/sign-up', 'account/sign-up.tsx', { id: 'sign-up-ar' }),
  route('en/sign-up', 'account/sign-up.tsx', { id: 'sign-up-en' }),
  ...['ar', 'en'].flatMap((lang) => [
    ...['accuracy', 'privacy', 'terms'].map((page) => route(`${lang}/${page}`, `about/${page}.tsx`, { id: `${page}-${lang}` })),
    route(`${lang}/404`, 'missing.tsx', { id: `missing-${lang}` }),
  ]),
  ...['ar', 'en'].map((lang) => route(`${lang}/app`, 'inside/inside.tsx', { id: `app-${lang}` }, [
    index('inside/home.tsx', { id: `shop-${lang}` }),
    route('add', 'inside/add.tsx', { id: `add-${lang}` }),
    route('accountants', 'inside/accountants.tsx', { id: `accountants-${lang}` }),
    route('settings', 'inside/settings.tsx', { id: `settings-${lang}` }),
    route('invoices/:id/edit?', 'inside/invoice.tsx', { id: `invoice-${lang}` }),
    // the same pages, for one client of an accountant
    route('shops/:shop', 'inside/client.tsx', { id: `client-${lang}` }, [
      index('inside/month.tsx', { id: `client-month-${lang}` }),
      route('add', 'inside/add.tsx', { id: `client-add-${lang}` }),
      route('invoices/:id/edit?', 'inside/invoice.tsx', { id: `client-invoice-${lang}` }),
    ]),
  ])),
] satisfies RouteConfig;
