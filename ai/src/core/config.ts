import { type Env as SettingsEnv, readSettings } from '@akeed/shared/settings';

/** wrangler.toml and the secrets change them, or .env in the evaluation. */
const DEFAULTS = {
  // Who reads the invoices, as provider:model. When one cannot, the next one does. All but the
  // first are skipped while their key is empty. The providers are in services/llm/providers.ts.
  VISION_MODELS: 'gemini:gemini-3.8-flash, gemini:gemini-3.5-flash-lite, groq:qwen/qwen3.8-27b',
  // For one call. The first model can need more than a minute. The others answer in a few seconds,
  // so a longer silence means that the answer never comes.
  VISION_TIMEOUT_SECONDS: 120,
  VISION_FALLBACK_TIMEOUT_SECONDS: 30,
  // The longest for one model, with its retries. Less if the caller cannot wait for all of them.
  VISION_SECONDS_PER_MODEL: 140,
  GEMINI_API_KEY: '',
  OPENAI_API_KEY: '',
  GROQ_API_KEY: '',
  OPENROUTER_API_KEY: '',
};

export type Config = typeof DEFAULTS;
export type Env = SettingsEnv<Config>;

export const loadConfig = (env: Env): Config => readSettings(DEFAULTS, env);
