import { westernDigits } from './text.ts';

/**
 * An exact number as text: "38.3", never "38.30", with 4 decimals at most. JavaScript's own numbers
 * would lose digits of a long lira amount, and 0.1 + 0.2 would not be 0.3.
 */
export type Money = string;

const DECIMALS = 4;
export const ONE = 10n ** BigInt(DECIMALS);

/** In ten-thousandths, to calculate with. */
export function toUnits(money: Money): bigint {
  const [whole = '', part = ''] = money.replace('-', '').split('.');
  const units = BigInt(whole + part.padEnd(DECIMALS, '0'));
  return money.startsWith('-') ? -units : units;
}

export function fromUnits(units: bigint): Money {
  const digits = String(units < 0n ? -units : units).padStart(DECIMALS + 1, '0');
  const text = `${digits.slice(0, -DECIMALS)}.${digits.slice(-DECIMALS)}`.replace(/\.?0+$/, '');
  return units < 0n ? `-${text}` : text;
}

/** What a person typed. null if it is no number, or has more than 14 digits or 4 decimals. */
export function parseMoney(value: string | number): Money | null {
  const text = westernDigits(String(value)).trim();
  return /^[+-]?(\d{1,14}(\.\d{0,4})?|\.\d{1,4})$/.test(text) ? clean(text) : null;
}

/** What the AI read, with 4 decimals at most. null if it is too long to be an amount. */
export function moneyFromNumber(value: number): Money | null {
  if (Math.abs(value) < 0.5 / Number(ONE)) return '0';
  const found = /^(-?\d{1,14})(?:\.(\d{1,4})(\d?)\d*)?$/.exec(String(value));
  if (!found) return null;
  const [, whole = '', part = '', next = '0'] = found;
  const units = toUnits(`${whole}.${part}`);
  if (Number(next || 0) < 5) return fromUnits(units);
  return fromUnits(whole.startsWith('-') ? units - 1n : units + 1n);
}

const clean = (text: string) => fromUnits(toUnits(text.replace('+', '')));
