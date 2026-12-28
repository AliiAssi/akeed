import { expect, test } from 'vitest';
import { cleanPhoto as clean } from '../src/application/services/invoices/photos.ts';
import { PNG } from './helpers.ts';

/** As a Buffer, which the tests can compare. */
const cleanPhoto = (photo: Uint8Array) => ({ ...clean(photo), data: Buffer.from(clean(photo).data) });

const bytes = (...parts: (string | number[] | Uint8Array)[]) =>
  Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))));
const u16 = (n: number) => [n >> 8, n & 255];

/** One block of a JPEG: FF, its type, its length, its content. */
const block = (type: number, content: Uint8Array) => bytes([0xff, type], u16(content.length + 2), content);
const JFIF = block(0xe0, bytes('JFIF\0'));
const PICTURE = bytes(block(0xda, bytes([1, 2])), [9, 0xff, 0, 8, 7, 0xff, 0xd9]);
const jpeg = (...blocks: Uint8Array[]) => bytes([0xff, 0xd8], JFIF, ...blocks, PICTURE);

/** What a phone writes: which way up the picture is, and where it was made. */
function exif(orientation: number, little = false): Buffer {
  const n = (value: number, size: number) => {
    const number = Buffer.alloc(size);
    little ? number.writeUIntLE(value, 0, size) : number.writeUIntBE(value, 0, size);
    return number;
  };
  const entry = (tag: number, value: number) => bytes(n(tag, 2), n(3, 2), n(1, 4), n(value, 2), n(0, 2));
  return bytes(little ? 'II' : 'MM', n(42, 2), n(8, 4), n(2, 2), entry(0x010f, 7), entry(0x0112, orientation), 'GPS 33.89 35.50');
}
const phone = (orientation: number, little?: boolean) => block(0xe1, bytes('Exif\0\0', exif(orientation, little)));

const chunk = (type: string, content: Uint8Array) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(content.length);
  return bytes(length, type, content, [0, 0, 0, 0]);
};
/** PNG with something put in after its first block. */
const png = (...chunks: Uint8Array[]) => bytes(PNG.subarray(0, 33), ...chunks, PNG.subarray(33));

test('what a phone hides in a photo is taken out, and the picture stays the same', () => {
  const xmp = block(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0<x>GPS</x>'));
  const color = block(0xe2, bytes('ICC_PROFILE\0'));
  const photo = jpeg(phone(1), xmp, color, block(0xed, bytes('Photoshop')), block(0xfe, bytes('a comment')));
  expect(cleanPhoto(photo)).toEqual({ data: jpeg(color), type: 'image/jpeg' });

  const text = ['tEXt', 'zTXt', 'iTXt', 'tIME'].map((type) => chunk(type, bytes('GPS')));
  const cleaned = cleanPhoto(png(chunk('eXIf', exif(1)), ...text, chunk('gAMA', bytes('1234'))));
  expect(cleaned).toEqual({ data: png(chunk('gAMA', bytes('1234'))), type: 'image/png' });
});

test('a clean photo stays the same', () => {
  expect(clean(PNG).data).toEqual(PNG);
  expect(cleanPhoto(jpeg()).data).toEqual(jpeg());
});

test('a photo on its side is refused, or the AI would read it that way', () => {
  for (const little of [true, false]) {
    for (const turned of [3, 6, 8]) expect(() => cleanPhoto(jpeg(phone(turned, little)))).toThrow('on its side');
    expect(cleanPhoto(jpeg(phone(1, little))).data).toEqual(jpeg());
  }
  expect(() => cleanPhoto(png(chunk('eXIf', exif(6))))).toThrow('on its side');
});

test('a photo that did not arrive completely is refused', () => {
  for (const photo of [jpeg(phone(1)), Buffer.from(PNG)]) {
    for (let length = 12; length < photo.length; length++) {
      expect(() => cleanPhoto(photo.subarray(0, length)), `${length} bytes`).toThrow('did not arrive completely');
    }
  }
});

test('nonsense inside a photo does not break us', () => {
  const broken = [bytes('Exif\0\0'), bytes('Exif\0\0MM'), bytes('Exif\0\0II', [42, 0, 255, 255, 255, 255])];
  for (const content of broken) expect(cleanPhoto(jpeg(block(0xe1, content))).data).toEqual(jpeg());
  for (const length of [0, 1]) {
    expect(() => cleanPhoto(bytes([0xff, 0xd8, 0xff, 0xe0], u16(length), 'xxxxxxxxxxxxxxxx'))).toThrow('completely');
  }
  expect(() => cleanPhoto(bytes(PNG.subarray(0, 8), [255, 255, 255, 255], 'IDATxxxx'))).toThrow('completely');
});

test('other files', () => {
  expect(() => cleanPhoto(bytes('%PDF-1.7'))).toThrow('PDF');
  expect(() => cleanPhoto(bytes('\0\0\0\x18ftypheic'))).toThrow('HEIC');
  for (const other of ['', '<html>', 'MZ\x90', 'RIFF\0\0\0\0WEBPVP8 ', 'GIF89a']) {
    expect(() => cleanPhoto(bytes(other))).toThrow('JPEG or PNG');
  }
});
