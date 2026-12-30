import type { IAIService } from '@akeed/shared/reading';
import { type Env as SettingsEnv, readSettings } from '@akeed/shared/settings';
import type { ReadMessage } from '../infrastructure/queue/iread-queue.ts';

const DEFAULTS = {
  ENVIRONMENT: 'development',
  // The browser may call us only from these websites, separated by commas.
  CORS_ORIGINS: '',

  JWT_SECRET: '',
  // How long a phone stays signed in: 30 days.
  JWT_EXPIRES_MIN: 43_200,
  // Mixed into every password, so that a stolen database is not enough to guess them. If it is
  // lost or changed, nobody can sign in with a password any more.
  PASSWORD_PEPPER: '',
  // More is safer and slower: 25,000 takes most of the 10 ms that a request has.
  PASSWORD_ROUNDS: 25_000,
  // The Web client ID from Google Cloud. It is public. Empty: Google sign-in is off.
  GOOGLE_CLIENT_ID: '',

  // For all models of the AI service together. It shares this time between them.
  AI_TIMEOUT_SECONDS: 300,
  MAX_UPLOAD_KB: 700,

  // Guests try the tool without an account. The free Gemini key reads about 10 invoices a day for
  // guests and shops together, then the backup models read. 0 a day: guests only see saved samples.
  GUEST_READS_PER_BROWSER: 5,
  GUEST_READS_PER_IP: 15,
  GUEST_READS_PER_DAY: 20,
  // A guest waits for the answer on the page.
  GUEST_TIMEOUT_SECONDS: 90,

  // Problems from the logs are sent to a Discord channel. Empty: no alerts.
  ALERTS_DISCORD_WEBHOOK_URL: '',
};

export type Config = typeof DEFAULTS;

/** What wrangler.toml gives us: the settings, and the services of Cloudflare. */
export type Env = SettingsEnv<Config> & {
  DB: D1Database;
  PHOTOS: R2Bucket;
  READS: Queue<ReadMessage>;
  AI: IAIService;
};

export function loadConfig(env: SettingsEnv<Config>): Config {
  const config = readSettings(DEFAULTS, env);
  for (const name of ['JWT_SECRET', 'PASSWORD_PEPPER'] as const) {
    if (config[name].length < 32) throw new Error(`Wrong setting: ${name} needs 32 characters or more`);
  }
  return config;
}
