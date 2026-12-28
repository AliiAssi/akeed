import type { createApp } from './app.ts';
import { applyEdit } from './application/services/invoices/checks.ts';
import { emptyValues } from './application/services/invoices/values.ts';
import { googleRequest, loginRequest, registerRequest } from './presentation/schemas/auth-schemas.ts';
import { editInvoiceRequest, listInvoicesQuery } from './presentation/schemas/invoice-schemas.ts';

/**
 * The first use of a piece of code is many times slower than the next, and a request may only take
 * 10 ms. Cloudflare does not count what happens while the app starts. So the slow pieces are used
 * once there, and their results are thrown away.
 */
export function warmUp(app: ReturnType<typeof createApp>): void {
  app.router.match('GET', '/healthz');

  const person = { email: 'a@example.com', password: '12345678', name: 'a', role: 'shop', shop_name: 'a', id_token: 'a' };
  for (const schema of [registerRequest, loginRequest, googleRequest]) schema.safeParse(person);
  listInvoicesQuery.safeParse({ month: '2027-01', status: 'ready', page: '1', page_size: '50' });

  const line = { description: 'a', quantity: '2', unit_price: '1.5', discount: '0', line_total: '3' };
  const amounts = { subtotal: '3', tax: 0, shipping: '0', rounding: '0', total: '3', total_lbp: '0' };
  const typed = { supplier: 'a', invoice_number: '1', date: '2027-01-01', currency: 'USD', lines: [line, line], ...amounts };
  const edit = editInvoiceRequest.parse({ ...typed, confirm: ['totals'], not_duplicate_of: [1] });
  editInvoiceRequest.safeParse({ total: 'x' });
  applyEdit({ values: emptyValues(), flags: [], confirmed: [] }, { ...emptyValues(), ...edit.changes }, edit.confirm);
}
