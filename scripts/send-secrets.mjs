/**
 * Sends the keys of .env to Cloudflare, without showing them: npm run secrets
 *
 * Only these, and only to the service that needs them. Run it again after changing one.
 */
import { execFileSync } from 'node:child_process';

const SECRETS = {
  ai: { needed: ['GEMINI_API_KEY'], optional: ['GROQ_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY'] },
  backend: {
    needed: ['JWT_SECRET', 'PASSWORD_PEPPER'],
    optional: ['GOOGLE_CLIENT_ID', 'ALERTS_DISCORD_WEBHOOK_URL'],
  },
};

const missing = Object.values(SECRETS).flatMap(({ needed }) => needed.filter((name) => !process.env[name]));
if (missing.length > 0) {
  console.error(`Nothing was sent. Missing in .env: ${missing.join(', ')}`);
  process.exit(1);
}
for (const [service, { needed, optional }] of Object.entries(SECRETS)) {
  const names = [...needed, ...optional.filter((name) => process.env[name])];
  console.log(`${service}: ${names.join(', ')}`);
  execFileSync('npx', ['wrangler', 'secret', 'bulk', '-c', `${service}/wrangler.toml`], {
    input: JSON.stringify(Object.fromEntries(names.map((name) => [name, process.env[name]]))),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}
