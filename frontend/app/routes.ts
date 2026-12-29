import { index, route, type RouteConfig } from '@react-router/dev/routes';

export default [
  index('start.tsx'),
  route('ar', 'home/home.tsx', { id: 'home-ar' }),
  route('en', 'home/home.tsx', { id: 'home-en' }),
] satisfies RouteConfig;
