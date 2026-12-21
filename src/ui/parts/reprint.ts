/* Attachment: words or figures that change are printed again, a small drop into place. For text that changes often, where
   the kit's `pulse` would be too much. Nothing when it first shows, nothing under reduced motion. */
import {animate, DURATION} from '../../kit/motion.ts';

const lastPrinted = new WeakMap<Element, unknown>();
export const reprint = (value: unknown) => (element: HTMLElement) => {
  if (lastPrinted.has(element) && lastPrinted.get(element) !== value)
    animate(element, [{opacity: 0.4, transform: 'translateY(-3px)'}, {}], DURATION.fast);
  lastPrinted.set(element, value);
};
