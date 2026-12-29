// Everything that moves with GSAP, and three effects from React Bits. One file, loaded after the page is visible.
import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(Flip, ScrollTrigger);
export { Flip, gsap, ScrollTrigger };
export { Counter, PixelSwap, ScrollReveal } from './reactbits';
