// Four components from React Bits (https://reactbits.dev), (c) 2026 David Haz, MIT + Commons Clause (rb/LICENSE.md):
// free inside an app like Akeed; the components themselves may not be sold or passed on.
import type { ComponentProps } from 'react';
import RBCounter from './rb/Counter';
import RBPixelSwap from './rb/PixelSwap';
import RBScrollReveal from './rb/ScrollReveal';

/** One sentence that goes from blurred to clear, word by word. Never by letter: that breaks Arabic. */
export const ScrollReveal = (p: ComponentProps<typeof RBScrollReveal>) => <RBScrollReveal splitBy="words" baseRotation={0} blurStrength={6} baseOpacity={0.3} {...p} />;
/** The photo dissolves into the values that Akeed read. */
export const PixelSwap = (p: ComponentProps<typeof RBPixelSwap>) => <RBPixelSwap pattern="pointer" intro={false} trigger={matchMedia('(hover: hover)').matches ? 'hover' : 'click'} {...p} />;
/** The month total rolls to its new value. ل.ل. stands outside. */
export const Counter = (p: ComponentProps<typeof RBCounter>) => <bdi dir="ltr" className="ak-counter"><RBCounter locale="en" prefix="$" decimals={2} intro={false} fontSize="1em" fontWeight={800} textColor="inherit" {...p} /></bdi>;
