/** ١٢٣ and ۱۲۳ become 123. */
export function westernDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
}

/** Text without the differences that do not matter: vowel marks, أ/ا, ة/ه, spaces, dots. */
export function plain(text: string | null): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي')
    .replace(/[^\p{L}\p{N}_]/gu, '');
}
