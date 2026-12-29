import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type Prepare, openContext } from './core/context.ts';
import type { AppEnv } from './presentation/app-env.ts';
import { authController } from './presentation/controllers/auth-controller.ts';
import { guestController } from './presentation/controllers/guest-controller.ts';
import { invoiceController } from './presentation/controllers/invoice-controller.ts';
import { shopController } from './presentation/controllers/shop-controller.ts';
import { errorHandler } from './presentation/error-handler.ts';
import { requireUser } from './presentation/guards.ts';
import { uploadLimit } from './presentation/uploads.ts';

/** `prepare` lets the tests put something else in the container. */
export function createApp(prepare?: Prepare): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found' } }, 404));

  app.use(async (c, next) => {
    const { container, alerts } = openContext(c.env, c.req.header('CF-Ray'), prepare);
    c.set('container', container);
    await next();
    c.executionCtx.waitUntil(alerts.flush());
  });

  app.get('/healthz', async (c) => {
    c.var.container.resolve('config'); // wrong settings must show here, and not only at a sign-in
    const works = await c.env.DB.prepare('SELECT 1').first().then(() => true, () => false);
    if (!works) c.var.container.resolve('logger').warn('the database does not answer');
    return c.json({ status: 'ok', database: works ? 'ok' : 'unavailable' });
  });

  const api = new Hono<AppEnv>();
  // Only our own website may call us from a browser
  api.use((c, next) => {
    const allowed = c.var.container.resolve('config').CORS_ORIGINS.split(',').map((origin) => origin.trim());
    return cors({
      origin: (origin) => (allowed.includes(origin) ? origin : null),
      allowHeaders: ['Authorization', 'Content-Type', 'X-Guest-Token', 'Idempotency-Key'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'],
      maxAge: 600,
    })(c, next);
  });
  api.use((c, next) => uploadLimit(c.var.container.resolve('config').MAX_UPLOAD_KB)(c, next));
  api.route('/', authController);
  api.route('/', guestController);
  api.use(requireUser); // from here on
  api.route('/', shopController);
  api.route('/', invoiceController);
  app.route('/api/v1', api);
  return app;
}
