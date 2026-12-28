import { createMiddleware } from 'hono/factory';
import { AuthError } from '../core/exceptions.ts';
import type { AppEnv } from './app-env.ts';

/** Only for people who are signed in. They are then in c.var.user. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = /^Bearer (.+)$/i.exec(c.req.header('Authorization') ?? '')?.[1];
  if (!token) throw new AuthError('Not authenticated');
  c.set('user', await c.var.container.resolve('authService').authenticate(token));
  await next();
});
