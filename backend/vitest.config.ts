import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 30_000 }, // GitHub's computers are slower than ours
  // wrangler gives us the pictures of the guest samples as bytes, so the tests do the same
  plugins: [
    {
      name: 'png-as-bytes',
      enforce: 'pre',
      load(id) {
        if (!id.endsWith('.png')) return null;
        const base64 = readFileSync(id, 'base64');
        return `export default Uint8Array.from(atob('${base64}'), (c) => c.charCodeAt(0)).buffer`;
      },
    },
  ],
});
