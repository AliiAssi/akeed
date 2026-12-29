import type { Config } from '@react-router/dev/config';

// No server: the public pages become HTML files when we build.
export default {
  ssr: false,
  prerender: ['/', ...['', 'try/', 'sign-in/', 'sign-up/', 'accuracy/', 'privacy/', 'terms/', '404/', 'app/', 'app/add/', 'app/accountants/', 'app/settings/'].flatMap((page) => [`/ar/${page}`, `/en/${page}`])],
} satisfies Config;
