import { Buffer } from 'node:buffer';
import { type PhotoType, photoType } from '@akeed/shared/photo';
import { BadFileError } from '../../../core/exceptions.ts';

const CUT_OFF = 'This photo did not arrive completely. Please send it again';
const TURNED = 'This photo is stored on its side. Please turn it and save it again';

/**
 * Checks a photo and takes out what a phone hides in it: where and when it was made, and the phone.
 * The picture itself is not touched.
 */
export function cleanPhoto(data: Uint8Array): { data: Uint8Array; type: PhotoType } {
  const type = photoType(data);
  const file = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (type === 'image/jpeg') return { data: new Uint8Array(cleanJpeg(file)), type };
  if (type === 'image/png') return { data: new Uint8Array(cleanPng(file)), type };
  const start = file.toString('latin1', 0, 12);
  if (start.startsWith('%PDF')) throw new BadFileError('PDF files are not supported yet, please send a photo');
  if (/^.{4}ftyp(heic|heix|hevc|mif1)/s.test(start)) {
    throw new BadFileError('iPhone HEIC photos are not supported yet, please send a JPEG');
  }
  throw new BadFileError('Please send a photo (JPEG or PNG)');
}

/** A JPEG is a list of blocks, FF + type + length, and then the picture. */
function cleanJpeg(file: Buffer): Buffer {
  const kept: Uint8Array[] = [file.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= file.length && file[at] === 0xff) {
    const type = file[at + 1] as number;
    if (type === 0xda) {
      if (file.lastIndexOf(Buffer.of(0xff, 0xd9)) < at) throw new BadFileError(CUT_OFF);
      return Buffer.concat([...kept, file.subarray(at)]);
    }
    const end = at + 2 + file.readUInt16BE(at + 2);
    const block = file.subarray(at, end);
    if (type === 0xe1 && block.toString('latin1', 4, 10) === 'Exif\0\0') refuseTurned(block.subarray(10));
    const isPrivate = type === 0xe1 || type === 0xed || type === 0xfe; // EXIF and XMP, IPTC, comments
    if (!isPrivate) kept.push(block);
    at = end;
  }
  throw new BadFileError(CUT_OFF);
}

/** A PNG is a list of blocks, length + type + content + checksum, up to IEND. */
function cleanPng(file: Buffer): Buffer {
  const kept: Uint8Array[] = [file.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= file.length) {
    const end = at + 12 + file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    if (end > file.length) break;
    if (type === 'eXIf') refuseTurned(file.subarray(at + 8, end - 4));
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) kept.push(file.subarray(at, end));
    if (type === 'IEND') return Buffer.concat(kept);
    at = end;
  }
  throw new BadFileError(CUT_OFF);
}

// A phone keeps the picture as its camera saw it, with a note "turn me". Without the note the AI
// would read the invoice on its side. The website turns photos itself, so this is only a guard.
function refuseTurned(exif: Buffer): void {
  const little = exif.toString('latin1', 0, 2) === 'II';
  const number = (at: number, bytes: number) => {
    if (at + bytes > exif.length) return 0;
    return little ? exif.readUIntLE(at, bytes) : exif.readUIntBE(at, bytes);
  };
  const list = number(4, 4);
  for (let i = 0; i < number(list, 2); i++) {
    const entry = list + 2 + 12 * i;
    if (number(entry, 2) === 0x0112 && number(entry + 8, 2) > 1) throw new BadFileError(TURNED);
  }
}
