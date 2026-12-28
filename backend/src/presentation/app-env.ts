import type { AuthenticatedUser } from '../core/auth.ts';
import type { Env } from '../core/config.ts';
import type { AppContainer } from '../core/registry.ts';

/** What Hono knows about our app: Cloudflare's services, and what we keep for one request. */
export interface AppEnv {
  Bindings: Env;
  Variables: { container: AppContainer; user: AuthenticatedUser };
}
