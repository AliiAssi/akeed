/** A photo that the API accepts: upright, JPEG, 700 KB at most, without what a phone hides in it. */
export interface Photo { file: Blob; url: string; width: number; height: number; /** of the PDF it comes from */ pages?: number }
export type PhotoProblem = 'heic' | 'other_file' | 'pdf' | 'broken';
export class PhotoError extends Error { constructor(readonly problem: PhotoProblem) { super(problem); } }

const LIMIT = 690 * 1024;
/** Long side and quality. The next one is only tried when the file is still too big. */
const TRIES = [[2000, 0.82], [2000, 0.72], [2000, 0.62], [1700, 0.62], [1400, 0.62]] as const;

/** What the file really is, from its first bytes and never from its name. */
export function kindOf(bytes: Uint8Array): 'photo' | 'pdf' | 'heic' | 'other' {
  const start = String.fromCharCode(...bytes.slice(0, 1024));
  if (start.includes('%PDF-')) return 'pdf';
  if (/^(\x89PNG|\xff\xd8\xff|GIF8|BM|RIFF....WEBP)/s.test(start) || /^.{4}ftypavi/s.test(start)) return 'photo';
  if (/^.{4}ftyp(hei|hev|mif1|msf1)/s.test(start)) return 'heic';
  return 'other';
}

/** The photo, or each page of a PDF. */
export async function* preparePhotos(file: Blob): AsyncGenerator<Photo> {
  const kind = kindOf(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
  if (kind === 'other') throw new PhotoError('other_file');
  if (kind === 'pdf') {
    try {
      const { pagesOf } = await import('./pdf');
      for await (const { page, pages } of pagesOf(file, TRIES[0][0])) yield { ...(await shrink(page)), pages };
      return;
    } catch { throw new PhotoError('pdf'); }
  }
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new PhotoError(kind === 'heic' ? 'heic' : 'broken'); });
  try { yield await shrink(picture); } finally { picture.close(); }
}
/** The first page is enough for a guest. */
export async function preparePhoto(file: Blob): Promise<Photo> {
  for await (const photo of preparePhotos(file)) return photo;
  throw new PhotoError('pdf');
}

async function shrink(picture: ImageBitmap | HTMLCanvasElement): Promise<Photo> {
  for (const [side, quality] of TRIES) {
    const k = Math.min(1, side / Math.max(picture.width, picture.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(picture.width * k), height: Math.round(picture.height * k) });
    const draw = canvas.getContext('2d')!;
    draw.fillStyle = '#fff'; // a PNG can be transparent
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.imageSmoothingQuality = 'high';
    draw.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (file && file.size <= LIMIT) return { file, url: URL.createObjectURL(file), width: canvas.width, height: canvas.height };
  }
  throw new PhotoError('broken');
}
