import type { Config } from '../../../core/config.ts';
import type { IVisionClient } from '../../iservices/llm/ivision-client.ts';
import { OpenAICompatibleClient } from './openai-compatible-client.ts';

/** Provider -> its address, and the name of its key. */
export const PROVIDERS = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    key: 'GEMINI_API_KEY',
  },
  openai: { url: 'https://api.openai.com/v1/chat/completions', key: 'OPENAI_API_KEY' },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: 'GROQ_API_KEY' },
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', key: 'OPENROUTER_API_KEY' },
} as const;

export function buildVisionClient(
  config: Config, provider: string, model: string, timeoutSeconds = config.VISION_TIMEOUT_SECONDS,
  settings?: Record<string, unknown>,
): IVisionClient {
  if (!Object.hasOwn(PROVIDERS, provider)) {
    const known = Object.keys(PROVIDERS).sort().join(', ');
    throw new Error(`Unknown model provider '${provider}'. Known: ${known}.`);
  }
  if (!model) throw new Error(`VISION_MODELS names no model for '${provider}'.`);
  const { url, key } = PROVIDERS[provider as keyof typeof PROVIDERS];
  if (!config[key]) throw new Error(`The model provider is '${provider}', so ${key} must be set.`);
  return new OpenAICompatibleClient({
    provider,
    url,
    apiKey: config[key],
    model,
    timeoutSeconds,
    settings,
  });
}
