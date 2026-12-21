/* animate: for a table's keyed rows. A row that changes place lifts off the board, travels to its new place and sets
   down; the further it goes the longer it takes. None under reduced motion. */
import {cubicInOut} from 'svelte/easing';
import type {AnimationConfig} from 'svelte/animate';
import {reducedMotion} from '../../../kit/motion.ts';

const LIFT = 0.035;

export function travel(row: Element, {from, to}: {from: DOMRect; to: DOMRect}): AnimationConfig {
  const distance = from.top - to.top;
  if (reducedMotion.matches || !distance) return {duration: 0};
  // the climbers pass over the ones they overtake; my own row (sticky, in view) stays over everyone
  const layer = getComputedStyle(row).position === 'sticky' ? 4 : distance > 0 ? 3 : 1;
  return {
    duration: Math.min(1100, 420 + Math.abs(distance) * 1.1),
    easing: cubicInOut,
    css: (t, u) =>
      `transform:translateY(${u * distance}px) scale(${1 + (distance > 0 ? LIFT : -LIFT) * Math.sin(Math.PI * t)});z-index:${layer}`,
  };
}
