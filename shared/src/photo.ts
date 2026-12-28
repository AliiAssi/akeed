export type PhotoType = 'image/jpeg' | 'image/png';

const startsWith = (data: Uint8Array, bytes: number[]) => bytes.every((byte, i) => data[i] === byte);

/** What the file really is, from its first bytes and never from its name. null: no JPEG or PNG. */
export function photoType(data: Uint8Array): PhotoType | null {
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  return null;
}
