import one from '../../../backend/guest_samples/1.json';
import onePhoto from '../../../backend/guest_samples/1.png';
import two from '../../../backend/guest_samples/2.json';
import twoPhoto from '../../../backend/guest_samples/2.png';
import three from '../../../backend/guest_samples/3.json';
import threePhoto from '../../../backend/guest_samples/3.png';
import type { Invoice } from '../ui/invoice';

/** The three invented invoices that guests can try, with what Akeed read on them. */
export interface Sample { id: number; photo: string; invoice: Invoice }
export const PHOTO = { width: 960, height: 1240 };

function sample(id: number, photo: string, { invoice: i }: typeof one): Sample {
  return {
    id, photo,
    invoice: {
      supplier: i.supplier, number: i.invoice_number, date: i.date.split('-').map(Number).reverse().join('/'), currency: i.currency,
      total: String(i.total), totalLbp: i.total_lbp ? String(i.total_lbp) : undefined, subtotal: String(i.subtotal), vat: String(i.tax),
      lines: i.lines.map((l) => ({ name: l.description, quantity: String(l.quantity), price: String(l.unit_price), discount: l.discount ? String(l.discount) : undefined, total: String(l.line_total) })),
    },
  };
}
export const SAMPLES: [Sample, Sample, Sample] = [sample(1, onePhoto, one), sample(2, twoPhoto, two), sample(3, threePhoto, three)];
