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

/** Its pages as pictures with this long side, one after the other. Loaded only when somebody chooses a PDF. */
export async function* pagesOf(file: Blob, side: number) {
  const loading = getDocument({ data: new Uint8Array(await file.arrayBuffer()), BinaryDataFactory: Files, useWorkerFetch: false });
  try {
    const pdf = await loading.promise;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n), size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: side / Math.max(size.width, size.height) });
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
      await page.render({ canvas, viewport, background: '#fff' }).promise;
      yield { page: canvas, pages: pdf.numPages };
    }
  } finally { await loading.destroy(); }
}
