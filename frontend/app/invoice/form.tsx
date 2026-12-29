import { useId, useState } from 'react';
import type { Line as Row } from '@akeed/shared/invoice';
import { parseMoney } from '@akeed/shared/money';
import { LINE_NUMBERS, TOTALS } from '@akeed/shared/rules';
import { Button, Choice, Field, Icon, Line } from '../ui/base';
import { clean, formatNumber, useSay } from '../ui/core';
import { lineFits, lineMakes, type Values } from './ask';

/** What stays empty on the paper is 0. The others must be typed. */
const MAY_BE_EMPTY = ['discount', 'subtotal', 'tax', 'shipping', 'rounding', 'total_lbp'];
const amount = (typed: string | null, key: string) => (!typed?.trim() && MAY_BE_EMPTY.includes(key) ? '0' : parseMoney(clean(typed ?? '')));
const parseRow = (row: Row<string>): Row<string> => ({ ...row, ...Object.fromEntries(LINE_NUMBERS.map((key) => [key, amount(row[key], key)])) });
/** 0 means "not on the paper": the field is empty then. */
const shown = (values: Values): Values => {
  const hide = (v: string | null) => (v === '0' ? '' : v);
  return { ...values, shipping: hide(values.shipping), rounding: hide(values.rounding), total_lbp: hide(values.total_lbp), lines: values.lines.map((l) => ({ ...l, discount: hide(l.discount) })) };
};

export interface PartFormProps { parts: string[]; values: Values; onSave: (values: Values, sure: string[]) => void; onBack?: () => void; busy?: boolean }
/** Fields for the parts of an invoice that a person wants to type. "line list" is all lines. */
export function PartForm({ parts, values, onSave, onBack, busy }: PartFormProps) {
  const say = useSay(), id = useId(), [draft, setDraft] = useState(() => shown(values)), [bad, setBad] = useState<string[]>([]);
  const has = (part: string) => parts.includes(part), set = (x: Partial<Values>) => setDraft({ ...draft, ...x });
  const allLines = has('line list'), rows = draft.lines.map((row, i) => [row, i] as const).filter(([, i]) => allLines || has(`line ${i + 1}`));
  const setRow = (i: number, x: Partial<Row<string>>) => set({ lines: draft.lines.map((l, k) => (k === i ? { ...l, ...x } : l)) });

  const send = () => {
    const wrong: string[] = [], out = { ...values };
    const text = (key: 'supplier' | 'date' | 'currency') => { const v = draft[key]?.trim(); if (v) out[key] = v; else wrong.push(key); };
    for (const key of ['supplier', 'date', 'currency'] as const) if (has(key)) text(key);
    if (has('invoice_number')) out.invoice_number = draft.invoice_number?.trim() || null;
    for (const key of [...(has('totals') ? TOTALS : []), ...(has('total_lbp') ? ['total_lbp' as const] : [])]) { out[key] = amount(draft[key], key); if (out[key] === null) wrong.push(key); }
    if (allLines && !draft.lines.length) out.lines = [];
    if (rows.length) out.lines = draft.lines.map((row, i) => {
      if (!rows.some(([, k]) => k === i)) return values.lines[i]!;
      const line = { ...parseRow(row), description: row.description?.trim() || null };
      for (const key of LINE_NUMBERS) if (line[key] === null) wrong.push(`${i}/${key}`);
      return line;
    });
    setBad(wrong);
    if (wrong.length) return requestAnimationFrame(() => document.querySelector<HTMLElement>(`[id="${id}"] [aria-invalid]`)?.focus());
    onSave(out, has('invoice_number') && out.invoice_number === null ? ['invoice_number'] : []);
  };

  const problem = (key: string, typed: string | null) => (bad.includes(key) ? (typed?.trim() ? say('This is not a number', 'هذا ليس رقماً') : say('Please fill this in', 'املأ هذه الخانة من فضلك')) : undefined);
  const sumName = { subtotal: say('Subtotal', 'المجموع قبل الضريبة'), tax: say('VAT', 'الضريبة'), shipping: say('Shipping', 'النقل'), rounding: say('Rounding', 'التدوير'), total: say('Total', 'المجموع العام') };
  const rowName = { quantity: say('Quantity', 'العدد'), unit_price: say('Price of one', 'سعر الوحدة'), discount: say('Discount', 'الحسم'), line_total: say('Total', 'المجموع') };
  const currencies = [...new Set(['USD', 'LBP', 'EUR', ...(values.currency ? [values.currency] : [])])];
  return (
    <form id={id} className="q-form" noValidate onSubmit={(e) => { e.preventDefault(); send(); }} onKeyDown={(e) => { if (e.key === 'Escape') onBack?.(); }}>
      {has('supplier') && <Field label={say('Supplier', 'المورّد')} value={draft.supplier ?? ''} onChange={(supplier) => set({ supplier })} error={problem('supplier', draft.supplier)} />}
      {(has('invoice_number') || has('date')) && <div className="q-two">
        {has('invoice_number') && <Field label={say('Invoice number', 'رقم الفاتورة')} hint={say('Leave it empty if there is none', 'اتركه فارغاً إذا لم تجد رقماً')} value={draft.invoice_number ?? ''} onChange={(invoice_number) => set({ invoice_number })} />}
        {has('date') && <Field label={say('Date', 'التاريخ')} type="date" value={draft.date ?? ''} onChange={(date) => set({ date })} error={problem('date', draft.date)} />}
      </div>}
      {has('currency') && <div className="q-currency"><p className="label">{say('Currency', 'العملة')}</p><Choice label={say('Currency', 'العملة')} value={draft.currency ?? undefined} onChange={(currency) => set({ currency })} options={currencies.map((c) => ({ value: c, label: currencyName(c, say) }))} />{bad.includes('currency') && <p className="small ak-danger-text">{say('Please choose one', 'اختر عملة من فضلك')}</p>}</div>}
      {rows.map(([row, i]) => (
        <fieldset key={i} className="q-row">
          <legend className={allLines ? 'ak-sr' : 'label'}><bdi>{row.description || say(`Line ${i + 1}`, `السطر ${i + 1}`)}</bdi></legend>
          {allLines && <div className="q-row-name"><Field label={say(`Line ${i + 1}`, `السطر ${i + 1}`)} value={row.description ?? ''} onChange={(description) => setRow(i, { description })} /><button type="button" className="ak-iconbtn" aria-label={say(`Remove line ${i + 1}`, `حذف السطر ${i + 1}`)} onClick={() => { setBad([]); set({ lines: draft.lines.filter((_, k) => k !== i) }); }}><Icon name="trash" /></button></div>}
          <div className="q-row-n">{LINE_NUMBERS.map((key) => <Field key={key} type="amount" label={rowName[key]} value={row[key] ?? ''} onChange={(v) => setRow(i, { [key]: v })} error={problem(`${i}/${key}`, row[key])} />)}</div>
          <RowCheck row={parseRow(row)} />
        </fieldset>
      ))}
      {allLines && <div><Button size="control" icon="plus" onClick={() => set({ lines: [...draft.lines, { description: '', quantity: '', unit_price: '', discount: '', line_total: '' }] })}>{say('Add a line', 'إضافة سطر')}</Button></div>}
      {values.lines.length > 0 && draft.lines.length !== values.lines.length && <p className="small" role="status">{say('Akeed will check all lines again.', 'سيراجع أكيد كل الأسطر من جديد.')}</p>}
      {has('totals') && <><p className="small ak-soft">{say('Leave empty what is not on the paper.', 'اترك فارغاً ما لا تجده على الورقة.')}</p><div className="q-sums">{TOTALS.map((key) => <Field key={key} type="amount" label={sumName[key]} value={draft[key] ?? ''} onChange={(v) => set({ [key]: v })} error={problem(key, draft[key])} />)}</div></>}
      {has('total_lbp') && <Field type="amount" label={say('Total in lira', 'المجموع بالليرة')} hint={say('Leave it empty if there is none', 'اتركه فارغاً إذا لم تجده')} value={draft.total_lbp ?? ''} onChange={(total_lbp) => set({ total_lbp })} error={problem('total_lbp', draft.total_lbp)} />}
      <div className="ak-row q-go"><Button kind="primary" type="submit" busy={busy}>{say('Save', 'حفظ')}</Button>{onBack && <Button kind="quiet" onClick={onBack}>{say('Back', 'رجوع')}</Button>}</div>
    </form>
  );
}

/** The sum of one line, live while typing. */
function RowCheck({ row }: { row: Row<string> }) {
  const say = useSay(), makes = lineMakes(row), fits = lineFits(row);
  return (
    <div className="q-row-check">
      <Line state={makes === null ? 'ready' : fits ? 'sure' : 'doubt'} height={18} weight={4} />
      <p className="small" role="status">{makes === null ? say('A number is missing', 'ينقص رقم') : fits ? say('It fits', 'الحساب صحيح') : <>{say('Makes ', 'يساوي ')}<bdi dir="ltr">{formatNumber(makes)}</bdi></>}</p>
    </div>
  );
}

export function currencyName(code: string, say: ReturnType<typeof useSay>) {
  return ({ USD: say('Dollars', 'دولار'), LBP: say('Lira', 'ليرة'), EUR: say('Euros', 'يورو') } as Record<string, string>)[code] ?? code;
}
