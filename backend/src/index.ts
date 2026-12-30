import { createApp } from './app.ts';
import type { Env } from './core/config.ts';
import { openContext } from './core/context.ts';
import type { ReadMessage } from './infrastructure/queue/iread-queue.ts';
import { warmUp } from './warm-up.ts';

const app = createApp();
warmUp(app);

export default {
  fetch: app.fetch,

  /** The uploaded invoices, one at a time, for the AI to read. */
  async queue(batch, env) {
    for (const message of batch.messages) {
      const { container, alerts } = openContext(env, message.id);
      try {
        await container.resolve('invoiceReader').read(message.body.invoice_id);
      } catch (error) {
        container.resolve('logger').error('an invoice stays in the queue', { problem: (error as Error).message });
        message.retry();
      }
      await alerts.flush();
    }
  },

  /** Once a night (see wrangler.toml). */
  async scheduled(_, env) {
    const { container, alerts } = openContext(env);
    try {
      await container.resolve('cleanupService').run();
    } catch (error) {
      container.resolve('logger').error('the cleanup stopped', { problem: (error as Error).message });
    }
    await alerts.flush();
  },
} satisfies ExportedHandler<Env, ReadMessage>;
