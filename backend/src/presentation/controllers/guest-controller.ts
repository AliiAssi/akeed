import { Hono } from 'hono';
import type { GuestReadingDTO } from '../../application/dtos/guest-dto.ts';
import { createGuestToken } from '../../core/auth.ts';
import type { AppEnv } from '../app-env.ts';
import { browserOf, guestOf, ipOf } from '../guests.ts';
import { readId } from '../schemas/common.ts';
import { readUpload } from '../uploads.ts';

const guestReadingResponse = ({ values, ...rest }: GuestReadingDTO) => ({ ...values, ...rest });

/** Trying the tool without an account. */
export const guestController = new Hono<AppEnv>()
  .get('/guest', async (c) => {
    const browser = (await browserOf(c)) ?? crypto.randomUUID();
    const status = await c.var.container.resolve('guestService').status({ browser, ip: ipOf(c) });
    const { JWT_SECRET } = c.var.container.resolve('config');
    // To keep in the browser and send back as X-Guest-Token
    return c.json({ guest_token: await createGuestToken(browser, JWT_SECRET), ...status });
  })
  .get('/guest/samples/:number{[0-9]+}/photo', (c) => {
    const photo = c.var.container.resolve('guestService').samplePhoto(readId(c, 'number'));
    return c.body(photo as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    });
  })
  .post('/guest/samples/:number{[0-9]+}/read', async (c) => {
    const guest = await guestOf(c);
    const reading = await c.var.container.resolve('guestService').readSample(guest, readId(c, 'number'));
    return c.json(guestReadingResponse(reading));
  })
  .post('/guest/read', async (c) => {
    const guest = await guestOf(c);
    const reading = await c.var.container.resolve('guestService').readPhoto(guest, await readUpload(c));
    return c.json(guestReadingResponse(reading));
  });
