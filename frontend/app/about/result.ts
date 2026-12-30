import { plural, type Lang } from '../ui/core';
import file from './results.json';

/** `unmarked`: how many of the 100 invoices had a wrong number that Akeed did not mark. null: not tested yet. */
export interface Result { date: string | null; unmarked: number | null }

/** results.json is filled in by hand, only after the final test, and always with the model that reads for our users. */
export const result: Result = file;

/** One square for each invoice of the test. */
export const squares = (unmarked: number | null) => [
  { kind: 'missed' as const, count: unmarked ?? 0 }, { kind: unmarked === null ? 'none' as const : 'right' as const, count: 100 - (unmarked ?? 0) }];

export const ofHundred = (lang: Lang, n: number) => plural(lang, n, { en: ['# of 100 invoices', '# of 100 invoices'],
  ar: { zero: '0 من 100 فاتورة', one: 'فاتورة واحدة من 100', two: 'فاتورتين من 100', few: '# فواتير من 100', other: '# فاتورة من 100' } });
