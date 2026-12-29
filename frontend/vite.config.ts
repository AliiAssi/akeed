import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: mode === 'test' ? [] : [reactRouter()],
  server: { fs: { allow: ['..'] } }, // the three sample invoices live in backend/guest_samples
  build: { assetsInlineLimit: 0 },
}));
