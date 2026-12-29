import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useMotion } from './core';

/**
 * A value that moves the parts of a scene. CSS says where every part stands for each value; when the value changes,
 * the parts marked with data-flip-id fly from their old place to the new one. Without GSAP they are simply there.
 */
export function useFlip<T>(first: T, box: RefObject<HTMLElement | null>, vars: { duration: number; stagger?: number }) {
  const m = useMotion(), [value, set] = useState(first);
  const from = useRef<Flip.FlipState>(undefined), flight = useRef<gsap.core.Timeline>(undefined);
  const change = (next: T) => {
    if (next === value) return;
    if (m && box.current) {
      from.current = m.Flip.getState(box.current.querySelectorAll('[data-flip-id]'), { props: 'opacity' });
      flight.current?.progress(1); // a new step may come in the middle of the last one
    }
    flushSync(() => set(next)); // no picture in between
  };
  useLayoutEffect(() => {
    const state = from.current;
    if (!m || !state) return;
    from.current = undefined;
    flight.current = m.Flip.from(state, { ease: 'power3.inOut', scale: true, ...vars, onComplete: () => m.gsap.set(state.targets, { clearProps: 'transform,transformOrigin,opacity' }) });
  }, [value]);
  return [value, change] as const;
}
