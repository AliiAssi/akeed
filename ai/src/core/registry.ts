import type { Container } from '@akeed/shared/container';
import type { Logger } from '@akeed/shared/logging';
import type { IReadingService } from '../application/iservices/ireading-service.ts';
import type { IVisionClient } from '../application/iservices/llm/ivision-client.ts';
import { buildVisionClient } from '../application/services/llm/providers.ts';
import { ResilientVisionClient } from '../application/services/llm/resilient-client.ts';
import { ReadingService } from '../application/services/reading-service.ts';
import { type Config, type Env, loadConfig } from './config.ts';

export interface Registry {
  config: Config;
  logger: Logger;
  models: IVisionClient[];
  readingService: IReadingService;
}

/** The model that reads the invoices, then those that replace it when it cannot. */
export function buildModels(config: Config, logger: Logger): IVisionClient[] {
  const models: IVisionClient[] = [];
  for (const name of config.VISION_MODELS.split(',').map((part) => part.trim())) {
    const [provider = '', ...model] = name.split(':');
    const seconds = models.length === 0 ? config.VISION_TIMEOUT_SECONDS : config.VISION_FALLBACK_TIMEOUT_SECONDS;
    try {
      models.push(new ResilientVisionClient(buildVisionClient(config, provider, model.join(':'), seconds)));
    } catch (error) {
      if (models.length === 0) throw error;
      logger.warn(`${name} will never read an invoice`, { problem: (error as Error).message });
    }
  }
  return models;
}

export function configure(container: Container<Registry>, env: Env, logger: Logger): Container<Registry> {
  return container
    .singleton('config', () => loadConfig(env))
    .singleton('logger', () => logger)
    .singleton('models', (c) => buildModels(c.resolve('config'), logger))
    .singleton(
      'readingService',
      (c) => new ReadingService(c.resolve('models'), c.resolve('config').VISION_SECONDS_PER_MODEL, logger),
    );
}
