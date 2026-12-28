import type { ErrorHandler } from 'hono';
import { AppError } from '../core/exceptions.ts';
import type { AppEnv } from './app-env.ts';

export const errorHandler: ErrorHandler<AppEnv> = (error, c) => {
  if (error instanceof AppError) {
    const { status, code, message, details } = error;
    if (status === 401) c.header('WWW-Authenticate', 'Bearer');
    return c.json({ error: { code, message, ...(details !== undefined && { details }) } }, status);
  }
  c.var.container.resolve('logger').error('unhandled error', {
    code: error.name,
    problem: error.message,
    where: `${c.req.method} ${c.req.path}`,
  });
  return c.json({ error: { code: 'internal_error', message: 'Internal server error' } }, 500);
};
