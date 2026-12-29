import { useEffect, useState } from 'react';
import { exportMonth, type ApiError, type MonthExport } from '../api';
import { Button, Dialog, Line } from '../ui/base';
import { useLang, useSay } from '../ui/core';
import { monthName } from '../ui/frames';
import { ExcelPanel, type ExcelPanelProps } from '../ui/invoice';
import { isOff } from './parts';
import { byCurrency, monthOf, queueOf, useGo, useShop } from './shop';

/** The approved invoices of the month as an Excel file. */
export function Excel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const lang = useLang(), { month } = useShop();
  return <Dialog title={monthName(month, lang)} open={open} onClose={onClose}>{open && <File onClose={onClose} />}</Dialog>;
}

/** What it says is what is in the file: both come from the same answer. */
function File({ onClose }: { onClose: () => void }) {
  const say = useSay(), lang = useLang(), go = useGo(), { shop, month, open, load } = useShop();
  const [data, setData] = useState<MonthExport>(), [problem, setProblem] = useState<string>(), [state, setState] = useState<ExcelPanelProps['state']>();
  const look = () => { setProblem(undefined); exportMonth(shop!.id, month).then((d) => setData({ ...d, totals: d.totals.sort((a, b) => byCurrency(a.currency, b.currency)) }), (e: ApiError) => setProblem(e.code)); };
  useEffect(() => { look(); void load(); void import('../excel').catch(() => { /* again on the click */ }); }, []);

  const make = async () => {
    setState('making');
    try {
      const { makeExcel, fileName, download } = await import('../excel');
      download(await makeExcel(data!.rows, data!.totals, lang, `${location.origin}/${lang}/app/invoices`), fileName(`${data!.shop} ${month}`));
      setState('done');
    } catch { setState('problem'); }
  };
  if (problem) return (
    <div className="ak-excel" role="alert">
      <p className="body">{isOff(problem) ? say('No connection to Akeed. Check the internet and try again.', 'لا يوجد اتصال بأكيد. تحقّق من الإنترنت وحاول من جديد.') : say('Akeed did not answer. Your invoices are safe. Please try again.', 'لم يُجب أكيد. فواتيرك بأمان. حاول من جديد من فضلك.')}</p>
      <Button onClick={look}>{say('Try again', 'إعادة المحاولة')}</Button>
    </div>
  );
  if (!data) return <div className="ak-excel" role="status"><span className="ak-sr">{say('Loading', 'جارٍ التحميل')}</span><Line state="ready" height={92} weight={8} length={220} /></div>;
  const first = queueOf(open, month)[0];
  return <ExcelPanel month={month} approved={data.rows.length} open={(open ?? []).filter((i) => monthOf(i) === month).length} state={state} onDownload={() => void make()}
    totals={data.totals.map((t) => ({ currency: t.currency, value: t.total ?? '0' }))} onCheck={first && (() => { onClose(); go(`invoices/${first.id}`); })} />;
}
