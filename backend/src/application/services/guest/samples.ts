import type { Reading } from '@akeed/shared/reading';
import photo1 from '../../../../guest_samples/1.png';
import photo2 from '../../../../guest_samples/2.png';
import photo3 from '../../../../guest_samples/3.png';
import reading1 from '../../../../guest_samples/1.json';
import reading2 from '../../../../guest_samples/2.json';
import reading3 from '../../../../guest_samples/3.json';

/** Invented invoices, made by scripts/make_guest_samples.py. Each has the reading we once got for it. */
export interface Sample {
  photo: ArrayBuffer;
  reading: Reading;
}

export const SAMPLES: Record<number, Sample> = {
  1: { photo: photo1, reading: reading1 as Reading },
  2: { photo: photo2, reading: reading2 as Reading },
  3: { photo: photo3, reading: reading3 as Reading },
};
