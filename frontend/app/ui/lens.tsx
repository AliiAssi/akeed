import type { ComponentProps } from 'react';
import RBFocusLens from './rb/FocusLens';

/** A magnifier over the photo, from React Bits. Laptop with a mouse only. Load it with lazy(). */
export default function FocusLens(p: ComponentProps<typeof RBFocusLens>) {
  return <RBFocusLens refraction={0} dispersion={0} softness={0} showBadge={false} zoom={2.4} {...p} />;
}
