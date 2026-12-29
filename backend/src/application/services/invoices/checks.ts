import * as shared from '@akeed/shared/checks';
import { allParts } from '@akeed/shared/rules';
import { InvalidChangeError } from '../../../core/exceptions.ts';
import type { InvoiceStateDTO, ValuesDTO } from '../../dtos/invoice-dto.ts';

export { exact, missingValues } from '@akeed/shared/checks';

/** The invoice after an edit. Refuses to confirm a part that this invoice does not have. */
export function applyEdit(state: InvoiceStateDTO, values: ValuesDTO, confirm: string[]): InvoiceStateDTO {
  const parts = allParts(values);
  const unknown = [...new Set(confirm)].filter((part) => !parts.includes(part)).sort();
  if (unknown.length > 0) throw new InvalidChangeError('This invoice has no such part', unknown);
  return shared.applyEdit(state, values, confirm);
}
