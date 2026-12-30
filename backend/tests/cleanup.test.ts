import type { Logger } from '@akeed/shared/logging';
import { expect, test } from 'vitest';
import { CleanupService, MOST_PHOTOS } from '../src/application/services/cleanup-service.ts';
import worker from '../src/index.ts';
import { GuestUsageRepository } from '../src/infrastructure/repositories/guest-usage-repository.ts';
import { InvoiceRepository } from '../src/infrastructure/repositories/invoice-repository.ts';
import { LoginAttemptRepository } from '../src/infrastructure/repositories/user-repository.ts';
import { R2FileStorage } from '../src/infrastructure/storage/r2-file-storage.ts';
import { PNG, setup } from './helpers.ts';

const app = setup();
const DAY = 24 * 3_600_000;

/** The cleanup of this many nights from now. Gives the errors it reported. */
async function clean(from = 2, nights = 16): Promise<string[]> {
  const { DB, PHOTOS } = app.env;
  const errors: string[] = [];
  const logger = { info() {}, warn() {}, error: (message: string) => errors.push(message) } as unknown as Logger;
  const repositories = [new LoginAttemptRepository(DB), new GuestUsageRepository(DB), new InvoiceRepository(DB)] as const;
  for (let night = from; night < from + nights; night++) {
    await new CleanupService(...repositories, new R2FileStorage(PHOTOS), logger, () => Date.now() + night * DAY).run();
  }
  return errors;
}
const photos = async () => (await app.env.PHOTOS.list()).objects.map(({ key }) => key).sort();
const leaveBehind = (n: number) => Promise.all(Array.from({ length: n }, () => new R2FileStorage(app.env.PHOTOS).save(PNG)));

test('photos without an invoice go, and everything of an invoice stays', async () => {
  const samer = await app.signUp('samer');
  for (let n = 0; n < 3; n++) await samer.upload();
  const [mine, before] = [await photos(), await app.rows('SELECT * FROM invoices')];
  await leaveBehind(20);

  expect(await clean()).toEqual([]);
  expect(await photos()).toEqual(mine);
  expect(await app.rows('SELECT * FROM invoices')).toEqual(before);
});

test('a photo of today stays: its invoice may be on its way', async () => {
  const names = Array.from({ length: 16 }, (_, n) => `uploads/${n.toString(16)}1`); // whichever group is next
  await Promise.all(names.map((name) => app.env.PHOTOS.put(name, PNG)));
  await worker.scheduled({} as never, app.env);
  expect(await photos()).toEqual(names);
  await clean();
  expect(await photos()).toEqual([]);
});

test('too many at once: nothing is deleted, and we hear about it', async () => {
  const { PHOTOS } = app.env;
  await Promise.all(Array.from({ length: MOST_PHOTOS + 1 }, (_, n) => PHOTOS.put(`uploads/a${n}`, PNG)));
  await PHOTOS.put('uploads/b1', PNG);
  expect(await clean()).toEqual(['too many photos have no invoice, so the cleanup deleted none']);
  expect(await photos()).toHaveLength(MOST_PHOTOS + 1); // only b1 is gone
});

test('more photos than R2 lists at once', async () => {
  const { PHOTOS } = app.env;
  await Promise.all(Array.from({ length: 1005 }, (_, n) => PHOTOS.put(`uploads/c${n}`, PNG)));
  const saved = await new R2FileStorage(PHOTOS).savedBefore('c', new Date(Date.now() + DAY).toISOString());
  expect(new Set(saved).size).toBe(1005);
});

test('old wrong passwords and old guest codes are forgotten, those of now are not', async () => {
  const day = (n: number) => new Date(Date.now() + n * DAY).toISOString();
  await app.env.DB.batch([
    app.env.DB.prepare('INSERT INTO login_attempts VALUES (?, ?, 3), (?, ?, 9)').bind('old@it.test', day(-2), 'now@it.test', day(0)),
    app.env.DB.prepare('INSERT INTO guest_usage VALUES (?, ?, 1), (?, ?, 2)').bind(day(-3).slice(0, 10), 'old', day(0).slice(0, 10), 'now'),
  ]);
  await worker.scheduled({} as never, app.env);
  expect(await app.rows('SELECT email FROM login_attempts')).toEqual([{ email: 'now@it.test' }]);
  expect(await app.rows('SELECT who FROM guest_usage')).toEqual([{ who: 'now' }]);
});

test('a database that does not answer deletes no photo', async () => {
  await leaveBehind(3);
  const DB = { prepare: () => { throw new Error('D1 is down'); } } as unknown as D1Database;
  await expect(worker.scheduled({} as never, { ...app.env, DB })).resolves.toBeUndefined();
  expect(await photos()).toHaveLength(3);
});
