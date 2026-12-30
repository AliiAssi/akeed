import { useEffect, type DragEvent } from 'react';
import { Button, Notice } from '../ui/base';
import { plural, useLang, useSay } from '../ui/core';
import { AppFrame } from '../ui/frames';
import { PhotoInput, UploadList, type UploadItem } from '../ui/invoice';
import { useGo, useShop } from './shop';
import { MOST_PAGES, useUploads, type Upload } from './uploads';

/** From paper to "sent". One photo goes on to its own page, several stay here in a list. */
export default function Add() {
  const say = useSay(), lang = useLang(), go = useGo(), { shop, find, uploads } = useShop(), { list, offline, cut } = useUploads(uploads, shop?.id);
  // the first page of a long PDF can arrive before the next one is ready
  const only = list.length === 1 && (list[0]!.photo?.pages ?? 1) === 1 ? list[0]!.invoice : undefined;
  useEffect(() => { if (only) go(`invoices/${only.id}`, { replace: true }); }, [only]);
  useEffect(() => () => uploads.tidy(), [uploads]);
  useEffect(() => { scrollTo({ top: 0, behavior: 'instant' }); }, []);
  const add = (files: File[]) => { if (shop) uploads.add(shop.id, files); };

  const wrong: Record<NonNullable<Upload['problem']>, string> = {
    heic: say('We cannot open this kind of photo (HEIC). Photograph the invoice from here instead.', 'لا نستطيع فتح هذا النوع من الصور (HEIC). صوّر الفاتورة من هنا مباشرة.'),
    other_file: say('Only photos and PDF files.', 'الصور وملفات PDF فقط.'), pdf: say('We could not open this PDF.', 'لم نتمكّن من فتح ملف PDF هذا.'), broken: say('We could not open this photo. Take it again.', 'لم نتمكّن من فتح هذه الصورة. صوّرها من جديد.'),
    bad_file: say('This photo did not arrive whole. Send it again.', 'لم تصل الصورة كاملة. أرسلها من جديد.'), not_found: say('You can no longer add to this shop.', 'لم يعد بإمكانك الإضافة إلى هذا المحل.'),
  };
  const items = list.map(({ key, photo, state, percent, problem, invoice }): UploadItem => ({
    id: key, photo: photo?.url, percent, problem: problem && wrong[problem],
    state: state === 'sent' ? ((invoice && find(invoice.id)) ?? invoice)?.status === 'reading' ? 'reading' : 'done' : state,
  })).reverse(); // the last photo first
  const sent = list.filter((u) => u.state === 'sent').length, left = list.filter((u) => u.state === 'waiting' || u.state === 'sending' || u.state === 'preparing').length;
  const drop = { onDragOver: (e: DragEvent) => e.preventDefault(), onDrop: (e: DragEvent) => { if (e.defaultPrevented) return; e.preventDefault(); if (e.dataTransfer.files.length) add([...e.dataTransfer.files]); } };
  return (
    <div {...drop}>
      <AppFrame className="s-adding" title={shop?.name ?? ''} back={() => go()} bar={shop && <PhotoInput next={list.length > 0} onPhotos={add} />}>
        <div className="s-add-page">
          <div className="s-add-head">
            <h1 className="q-title">{sent ? plural(lang, sent, { en: ['# added', '# added'], ar: { one: 'أُضيفت فاتورة', two: 'أُضيفت فاتورتان', few: 'أُضيفت # فواتير', other: 'أُضيفت # فاتورة' } }) : list.length ? say('Adding invoices', 'إضافة الفواتير') : say('Add invoices', 'إضافة فواتير')}</h1>
            {list.length > 0 && <Button size="control" onClick={() => go()}>{say('Done', 'تم')}</Button>}
            <p className="body" role="status">
              {!list.length ? say('Show all four corners. A dark table helps.', 'أظهر الزوايا الأربع. الطاولة الداكنة تساعد.')
                : left && offline ? say('No internet. The photos are safe on this device and will be sent later.', 'لا يوجد إنترنت. الصور محفوظة على هذا الجهاز وستُرسل لاحقاً.')
                : left ? plural(lang, left, { en: ['# photo is on its way.', '# photos are on their way.'], ar: { one: 'صورة واحدة في الطريق.', two: 'صورتان في الطريق.', few: '# صور في الطريق.', other: '# صورة في الطريق.' } })
                : sent ? say('All are sent. You can close this page.', 'أُرسلت كلّها. يمكنك إغلاق الصفحة.') : ''}
            </p>
          </div>
          {cut && <Notice title={say(`Only the first ${MOST_PAGES} pages of the PDF were added.`, `أُضيفت أول ${MOST_PAGES} صفحة فقط من ملف PDF.`)} />}
          {items.length > 0 && <UploadList items={items} onRemove={(key) => uploads.remove(key)} onRetry={(key) => uploads.again(key)} onOpen={(key) => { const { invoice } = list.find((u) => u.key === key)!; go(`invoices/${invoice!.id}`); }} />}
          <div className="s-drop"><PhotoInput kind="drop" onPhotos={add} /></div>
        </div>
      </AppFrame>
    </div>
  );
}
