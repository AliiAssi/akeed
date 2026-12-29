import type { Config } from '@react-router/dev/config';

// No server: the public pages become HTML files when we build.
export default {
  ssr: false,
  prerender: ['/', '/ar/', '/en/', '/ar/try/', '/en/try/'],
} satisfies Config;
