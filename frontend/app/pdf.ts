import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import jbig2 from 'pdfjs-dist/wasm/jbig2.wasm?url';
import openjpeg from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import qcms from 'pdfjs-dist/wasm/qcms_bg.wasm?url';

GlobalWorkerOptions.workerSrc = worker;

/** Scanners put pictures in a PDF that need these. pdf.js asks for them by name, our files have other names. */
const DECODERS: Record<string, string> = { 'jbig2.wasm': jbig2, 'openjpeg.wasm': openjpeg, 'qcms_bg.wasm': qcms };
class Files {
  async fetch({ filename }: { filename: string }) {
    const url = DECODERS[filename];
    if (!url) throw new Error(`pdf.js asks for ${filename}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

/** The first page as a picture with this long side. Loaded only when somebody chooses a PDF. */
export async function firstPage(file: Blob, side: number) {
  const loading = getDocument({ data: new Uint8Array(await file.arrayBuffer()), BinaryDataFactory: Files, useWorkerFetch: false });
  try {
    const pdf = await loading.promise, page = await pdf.getPage(1), size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height) });
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    await page.render({ canvas, viewport, background: '#fff' }).promise;
    return { page: canvas, pages: pdf.numPages };
  } finally { await loading.destroy(); }
}
