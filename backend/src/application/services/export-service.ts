import { type Money, fromUnits, toUnits } from '@akeed/shared/money';
import { NotFoundError } from '../../core/exceptions.ts';
import type { IInvoiceRepository } from '../../infrastructure/irepositories/iinvoice-repository.ts';
import type { IShopRepository } from '../../infrastructure/irepositories/ishop-repository.ts';
import { AMOUNTS, type Amounts, type ExportDTO, type ExportRowDTO } from '../dtos/export-dto.ts';
import type { InvoiceDTO } from '../dtos/invoice-dto.ts';
import type { IExportService } from '../iservices/iexport-service.ts';

const EVERYTHING = { page: 1, page_size: 10_000 };

export class ExportService implements IExportService {
  constructor(
    private readonly invoices: IInvoiceRepository,
    private readonly shops: IShopRepository,
  ) {}

  async exportMonth(userId: number, shopId: number, month: string): Promise<ExportDTO> {
    const shop = await this.shops.getForUser(shopId, userId);
    if (!shop) throw new NotFoundError('Shop not found');
    const { items } = await this.invoices.search(shopId, { month, status: ['approved'], ...EVERYTHING });
    const rows = items.map(toRow);
    return { shop: shop.name, month, rows, totals: totalsByCurrency(rows) };
  }
}

const sum = (...values: (Money | null)[]) => fromUnits(values.reduce((all, x) => all + toUnits(x ?? '0'), 0n));

export function toRow({ id, values, approved_by }: InvoiceDTO): ExportRowDTO {
  const { date, supplier, invoice_number, currency, subtotal, tax, total } = values;
  const lira = currency === 'LBP' ? total : values.total_lbp;
  return {
    id, date, supplier, invoice_number, currency, subtotal, tax,
    shipping_and_rounding: sum(values.shipping, values.rounding),
    total,
    total_lbp: lira === '0' ? null : lira, // 0: no lira total is printed
    checked_by: approved_by,
  };
}

export function totalsByCurrency(rows: ExportRowDTO[]): ExportDTO['totals'] {
  const currencies = [...new Set(rows.map((row) => row.currency ?? ''))].sort();
  return currencies.map((currency) => {
    const same = rows.filter((row) => (row.currency ?? '') === currency);
    const totals = Object.fromEntries(AMOUNTS.map((key) => [key, sum(...same.map((row) => row[key]))]));
    return { currency, ...(totals as Amounts<Money>) };
  });
}
