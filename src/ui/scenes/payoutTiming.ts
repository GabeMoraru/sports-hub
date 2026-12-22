/* When a payout's big things happen, in milliseconds, and where: the scene (payout.ts) and the screen around it
   (parts/results/revealMoments.ts) keep to the same. No three.js here: the screen reads it before the scene loads. */

/** an event: the wall of flaps falls into place, posts its words, and goes again */
export const WALL_STANDS_MS = 3300;
/** and the chips come out of it this long after its first flap: its words stand alone for a beat first */
export const BURST_AFTER_MS = 1400;
/** the counter takes this much height over the button, as a share of the screen's width */
export const COUNTER_SHARE = 0.26;
/** and the chips on it, stacked or heaped, this much */
export const CHIPS_SHARE = {nod: 0.24, payday: 0.27, event: 0.35};
