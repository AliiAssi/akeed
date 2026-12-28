import { Hono } from 'hono';
import type { AppEnv } from '../app-env.ts';
import { requireUser } from '../guards.ts';
import { googleRequest, loginRequest, registerRequest, tokenResponse, userResponse } from '../schemas/auth-schemas.ts';
import { readBody } from '../schemas/common.ts';

export const authController = new Hono<AppEnv>()
  .post('/auth/register', async (c) => {
    const body = await readBody(c, registerRequest);
    return c.json(tokenResponse(await c.var.container.resolve('authService').register(body)), 201);
  })
  .post('/auth/login', async (c) => {
    const { email, password } = await readBody(c, loginRequest);
    return c.json(tokenResponse(await c.var.container.resolve('authService').login(email, password)));
  })
  .post('/auth/google', async (c) => {
    const body = await readBody(c, googleRequest);
    return c.json(tokenResponse(await c.var.container.resolve('authService').google(body)));
  })
  // What the sign-in page needs. No Google client ID: hide the Google button.
  .get('/auth/config', (c) => {
    return c.json({ google_client_id: c.var.container.resolve('config').GOOGLE_CLIENT_ID || null });
  })
  .get('/me', requireUser, async (c) => {
    return c.json(userResponse(await c.var.container.resolve('authService').getMe(c.var.user.id)));
  });
