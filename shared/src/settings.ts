export type Env<T> = { [K in keyof T]?: string };

/**
 * The settings of wrangler.toml, .env and the secrets, over their default values. A number must stay
 * a number. Without a library, because Cloudflare gives each request only 10 ms.
 */
export function readSettings<T extends Record<string, string | number>>(defaults: T, env: Env<T>): T {
  const settings: Record<string, string | number> = { ...defaults };
  for (const [name, byDefault] of Object.entries(defaults)) {
    const value = env[name]?.trim();
    if (value === undefined) continue;
    settings[name] = typeof byDefault === 'number' ? Number(value || Number.NaN) : value;
    if (typeof byDefault === 'number' && !(Number(settings[name]) >= 0)) {
      throw new Error(`Wrong setting: ${name} must be a number, 0 or more`);
    }
  }
  return settings as T;
}
