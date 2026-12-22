/* How a ticket comes and goes on the reveal: printed out from under the board, pushed across the counter once it has
   paid, dropped when it has not. Paper never fades, except under reduced motion. */
import {cubicIn, cubicOut} from 'svelte/easing';
import {fade, type TransitionConfig} from 'svelte/transition';
import {REDUCED_FADE_MS, reducedMotion} from '../../../kit/motion.ts';
import type {BetStatus} from '../../../model/types.ts';

const PRINT_MS = 480;
const LEAVE_MS = 340;
/** the ticket before it is on its way out first */
const PRINT_DELAY_MS = 200;

export const printOut = (node: Element, {isStill}: {isStill: boolean}): TransitionConfig => {
  if (isStill) return {duration: 0};
  if (reducedMotion.matches) return fade(node, {duration: REDUCED_FADE_MS});
  return {
    duration: PRINT_MS,
    delay: PRINT_DELAY_MS,
    easing: cubicOut,
    css: (_, left) => `transform:translateY(${-108 * left}%)`,
  };
};

export const leave = (node: Element, {status}: {status: BetStatus}): TransitionConfig => {
  if (reducedMotion.matches) return fade(node, {duration: REDUCED_FADE_MS});
  const isPaid = status === 'won';
  return {
    duration: LEAVE_MS,
    easing: cubicIn,
    css: (_, gone) =>
      isPaid
        ? `transform:translateX(${118 * gone}%) rotate(${5 * gone}deg)`
        : `transform:translateY(${620 * gone}px) rotate(${-7 * gone}deg)`,
  };
};
