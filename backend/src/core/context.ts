import { consoleSink, createLogger } from '@akeed/shared/logging';
import { AlertRepository } from '../infrastructure/repositories/alert-repository.ts';
import { Alerts } from './alerts.ts';
import type { Env } from './config.ts';
import { type AppContainer, configure } from './registry.ts';

/** What one request, or one invoice from the queue, works with. */
export interface AppContext {
  container: AppContainer;
  alerts: Alerts;
}

/** Tests use it to put something else in the container. */
export type Prepare = (container: AppContainer) => void;

export function openContext(env: Env, requestId?: string, prepare: Prepare = () => {}): AppContext {
  const alerts = new Alerts({
    alerts: new AlertRepository(env.DB),
    webhookUrl: env.ALERTS_DISCORD_WEBHOOK_URL?.trim() ?? '',
    environment: env.ENVIRONMENT ?? 'development',
    requestId,
  });
  const container = configure(env, createLogger(consoleSink, alerts.sink));
  prepare(container);
  return { container, alerts };
}
