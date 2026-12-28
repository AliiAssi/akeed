import type { Context } from 'hono';
import * as z from 'zod';
import { AppError } from '../../core/exceptions.ts';
import type { AppEnv } from '../app-env.ts';

export const email = z.string().trim().pipe(z.email().max(320));
export const name = z.string().trim().min(1).max(120);
export const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, 'a month looks like 2027-01');

function check<S extends z.ZodType>(schema: S, value: unknown, from: string): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  // Never the value itself: it can be a password
  const problems = result.error.issues.map(({ code, path, message }) => ({ type: code, loc: [from, ...path], msg: message }));
  throw new AppError(422, 'validation_error', 'Invalid request', problems);
}

export async function readBody<S extends z.ZodType>(c: Context<AppEnv>, schema: S): Promise<z.output<S>> {
  return check(schema, await c.req.json().catch(() => undefined), 'body');
}

export function readQuery<S extends z.ZodType>(c: Context<AppEnv>, schema: S): z.output<S> {
  return check(schema, c.req.query(), 'query');
}

/** Ids in our routes are digits only: see the controllers. */
export const readId = (c: Context<AppEnv>, param: string) => Number(c.req.param(param));
