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
  ...['ar', 'en'].map((lang) => route(`${lang}/app`, 'inside/inside.tsx', { id: `app-${lang}` }, [
    index('inside/home.tsx', { id: `shop-${lang}` }),
    route('add', 'inside/add.tsx', { id: `add-${lang}` }),
    route('invoices/:id/edit?', 'inside/invoice.tsx', { id: `invoice-${lang}` }),
  ])),
] satisfies RouteConfig;
