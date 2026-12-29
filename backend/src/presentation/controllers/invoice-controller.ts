import { type Context, Hono } from 'hono';
import type { AppEnv } from '../app-env.ts';
import { readBody, readId, readQuery } from '../schemas/common.ts';
import { editInvoiceRequest, invoiceResponse, listInvoicesQuery } from '../schemas/invoice-schemas.ts';
import { readUpload } from '../uploads.ts';

const invoices = (c: Context<AppEnv>) => c.var.container.resolve('invoiceService');
const ONE = '/invoices/:invoice{[0-9]+}';
const OF_SHOP = '/shops/:shop{[0-9]+}/invoices';

export const invoiceController = new Hono<AppEnv>()
  .post(OF_SHOP, async (c) => {
    const key = c.req.header('Idempotency-Key')?.slice(0, 100) || null;
    const uploaded = await invoices(c).upload(c.var.user.id, readId(c, 'shop'), await readUpload(c), key);
    return c.json(invoiceResponse(uploaded), 201);
  })
  .get(OF_SHOP, async (c) => {
    const search = readQuery(c, listInvoicesQuery);
    const { items, total } = await invoices(c).list(c.var.user.id, readId(c, 'shop'), search);
    return c.json({ items: items.map(invoiceResponse), total, page: search.page, page_size: search.page_size });
  })
  .get(ONE, async (c) => {
    return c.json(invoiceResponse(await invoices(c).get(c.var.user.id, readId(c, 'invoice'))));
  })
  .patch(ONE, async (c) => {
    const edit = await readBody(c, editInvoiceRequest);
    return c.json(invoiceResponse(await invoices(c).edit(c.var.user.id, readId(c, 'invoice'), edit)));
  })
  .delete(ONE, async (c) => {
    await invoices(c).delete(c.var.user.id, readId(c, 'invoice'));
    return c.body(null, 204);
  })
  .post(`${ONE}/approve`, async (c) => {
    return c.json(invoiceResponse(await invoices(c).approve(c.var.user.id, readId(c, 'invoice'))));
  })
  .post(`${ONE}/reopen`, async (c) => {
    return c.json(invoiceResponse(await invoices(c).reopen(c.var.user.id, readId(c, 'invoice'))));
  })
  .post(`${ONE}/read-again`, async (c) => {
    return c.json(invoiceResponse(await invoices(c).readAgain(c.var.user.id, readId(c, 'invoice'))));
  })
  .get(`${ONE}/photo`, async (c) => {
    const { data, type } = await invoices(c).photo(c.var.user.id, readId(c, 'invoice'));
    return c.body(data as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': type,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
  })
  .delete(`${ONE}/photo`, async (c) => {
    return c.json(invoiceResponse(await invoices(c).deletePhoto(c.var.user.id, readId(c, 'invoice'))));
  });
