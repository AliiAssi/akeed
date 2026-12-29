import 'react';

declare module 'react' {
  interface CSSProperties {
    /** The place of a row, for home.css. */
    '--i'?: number;
    /** How many signs the total has, to choose its size. */
    '--n'?: number;
    /** The shape and size of a photo, for akeed.css. */
    '--ratio'?: number;
    '--zoom'?: number;
  }
}
