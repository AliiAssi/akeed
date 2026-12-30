import { Container } from '@akeed/shared/container';
import type { Logger } from '@akeed/shared/logging';
import type { IAIGateway } from '../application/iservices/iai-gateway.ts';
import type { IAuthService } from '../application/iservices/iauth-service.ts';
import type { ICleanupService } from '../application/iservices/icleanup-service.ts';
import type { IExportService } from '../application/iservices/iexport-service.ts';
import type { IGoogleVerifier } from '../application/iservices/igoogle-verifier.ts';
import type { IGuestService } from '../application/iservices/iguest-service.ts';
import type { IInvoiceReader } from '../application/iservices/iinvoice-reader.ts';
import type { IInvoiceService } from '../application/iservices/iinvoice-service.ts';
import type { IPasswordHasher } from '../application/iservices/ipassword-hasher.ts';
import type { IShopService } from '../application/iservices/ishop-service.ts';
import { AIGateway } from '../application/services/ai-gateway.ts';
import { AuthService } from '../application/services/auth-service.ts';
import { CleanupService } from '../application/services/cleanup-service.ts';
import { ExportService } from '../application/services/export-service.ts';
import { GoogleVerifier } from '../application/services/google-verifier.ts';
import { SAMPLES, type Sample } from '../application/services/guest/samples.ts';
import { GuestService } from '../application/services/guest-service.ts';
import { InvoiceReader } from '../application/services/invoice-reader.ts';
import { InvoiceService } from '../application/services/invoice-service.ts';
import { PasswordHasher } from '../application/services/password-hasher.ts';
import { ShopService } from '../application/services/shop-service.ts';
import type { IGuestUsageRepository } from '../infrastructure/irepositories/iguest-usage-repository.ts';
import type { IInvoiceRepository } from '../infrastructure/irepositories/iinvoice-repository.ts';
import type { IShopRepository } from '../infrastructure/irepositories/ishop-repository.ts';
import type { ILoginAttemptRepository, IUserRepository } from '../infrastructure/irepositories/iuser-repository.ts';
import type { IReadQueue } from '../infrastructure/queue/iread-queue.ts';
import { ReadQueue } from '../infrastructure/queue/read-queue.ts';
import { GuestUsageRepository } from '../infrastructure/repositories/guest-usage-repository.ts';
import { InvoiceRepository } from '../infrastructure/repositories/invoice-repository.ts';
import { ShopRepository } from '../infrastructure/repositories/shop-repository.ts';
import { LoginAttemptRepository, UserRepository } from '../infrastructure/repositories/user-repository.ts';
import type { IFileStorage } from '../infrastructure/storage/ifile-storage.ts';
import { R2FileStorage } from '../infrastructure/storage/r2-file-storage.ts';
import { type Config, type Env, loadConfig } from './config.ts';

export interface Registry {
  config: Config;
  logger: Logger;
  now: () => number;
  samples: Record<number, Sample>;

  users: IUserRepository;
  loginAttempts: ILoginAttemptRepository;
  shops: IShopRepository;
  invoices: IInvoiceRepository;
  guestUsage: IGuestUsageRepository;
  files: IFileStorage;
  readQueue: IReadQueue;

  aiGateway: IAIGateway;
  googleVerifier: IGoogleVerifier;
  passwordHasher: IPasswordHasher;
  authService: IAuthService;
  shopService: IShopService;
  invoiceService: IInvoiceService;
  invoiceReader: IInvoiceReader;
  exportService: IExportService;
  guestService: IGuestService;
  cleanupService: ICleanupService;
}

export type AppContainer = Container<Registry>;

/** Everything one request can need. Made on first use, so what it does not need costs nothing. */
export function configure(env: Env, logger: Logger): AppContainer {
  const config = (c: AppContainer) => c.resolve('config');
  return new Container<Registry>()
    .singleton('config', () => loadConfig(env))
    .singleton('logger', () => logger)
    .singleton('now', () => Date.now)
    .singleton('samples', () => SAMPLES)

    .singleton('users', () => new UserRepository(env.DB))
    .singleton('loginAttempts', () => new LoginAttemptRepository(env.DB))
    .singleton('shops', () => new ShopRepository(env.DB))
    .singleton('invoices', () => new InvoiceRepository(env.DB))
    .singleton('guestUsage', () => new GuestUsageRepository(env.DB))
    .singleton('files', () => new R2FileStorage(env.PHOTOS))
    .singleton('readQueue', () => new ReadQueue(env.READS))

    .singleton('aiGateway', () => new AIGateway(env.AI, logger))
    .singleton('googleVerifier', (c) => new GoogleVerifier(config(c).GOOGLE_CLIENT_ID, logger))
    .singleton('passwordHasher', (c) => new PasswordHasher(config(c).PASSWORD_PEPPER, config(c).PASSWORD_ROUNDS))
    .singleton(
      'authService',
      (c) =>
        new AuthService(
          c.resolve('users'), c.resolve('loginAttempts'), c.resolve('passwordHasher'),
          c.resolve('googleVerifier'), config(c), logger,
        ),
    )
    .singleton('shopService', (c) => new ShopService(c.resolve('shops'), c.resolve('users')))
    .singleton(
      'invoiceService',
      (c) =>
        new InvoiceService(
          c.resolve('invoices'), c.resolve('shops'), c.resolve('files'), c.resolve('readQueue'), logger,
        ),
    )
    .singleton(
      'invoiceReader',
      (c) =>
        new InvoiceReader(
          c.resolve('invoices'), c.resolve('files'), c.resolve('aiGateway'), config(c).AI_TIMEOUT_SECONDS, logger,
        ),
    )
    .singleton('exportService', (c) => new ExportService(c.resolve('invoices'), c.resolve('shops')))
    .singleton(
      'guestService',
      (c) =>
        new GuestService(
          c.resolve('aiGateway'), c.resolve('guestUsage'), c.resolve('samples'), config(c), logger, c.resolve('now'),
        ),
    )
    .singleton(
      'cleanupService',
      (c) =>
        new CleanupService(
          c.resolve('loginAttempts'), c.resolve('guestUsage'), c.resolve('invoices'), c.resolve('files'), logger,
          c.resolve('now'),
        ),
    );
}
