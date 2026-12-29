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
  route('ar/app', 'account/inside.tsx', { id: 'app-ar' }),
  route('en/app', 'account/inside.tsx', { id: 'app-en' }),
] satisfies RouteConfig;
