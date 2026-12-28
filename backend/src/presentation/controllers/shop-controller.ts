import { Hono } from 'hono';
import * as z from 'zod';
import type { AppEnv } from '../app-env.ts';
import { userResponse } from '../schemas/auth-schemas.ts';
import { email, month, readBody, readId, readQuery } from '../schemas/common.ts';

const inMonth = z.object({ month });
const accountant = z.object({ email });

export const shopController = new Hono<AppEnv>()
  .get('/shops', async (c) => {
    const { month } = readQuery(c, inMonth);
    return c.json(await c.var.container.resolve('shopService').listShops(c.var.user.id, month));
  })
  .get('/shops/:shop{[0-9]+}/accountants', async (c) => {
    const shops = c.var.container.resolve('shopService');
    return c.json((await shops.listAccountants(c.var.user.id, readId(c, 'shop'))).map(userResponse));
  })
  .post('/shops/:shop{[0-9]+}/accountants', async (c) => {
    const { email } = await readBody(c, accountant);
    const shops = c.var.container.resolve('shopService');
    return c.json(userResponse(await shops.addAccountant(c.var.user.id, readId(c, 'shop'), email)), 201);
  })
  .delete('/shops/:shop{[0-9]+}/accountants/:accountant{[0-9]+}', async (c) => {
    const shops = c.var.container.resolve('shopService');
    await shops.removeAccountant(c.var.user.id, readId(c, 'shop'), readId(c, 'accountant'));
    return c.body(null, 204);
  })
  .get('/shops/:shop{[0-9]+}/export', async (c) => {
    const { month } = readQuery(c, inMonth);
    return c.json(await c.var.container.resolve('exportService').exportMonth(c.var.user.id, readId(c, 'shop'), month));
  });
