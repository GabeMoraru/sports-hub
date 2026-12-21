/* Plays a bet's moments on the app's paced clock. `finish()` goes straight to the end; `isStill` starts there (a result
   seen before, or reduced motion). */
import {reducedMotion} from '../../../kit/motion.ts';
import {afterPaced} from '../../../kit/pace.svelte.ts';
import type {Bet} from '../../../model/types.ts';
import {momentsOf} from './revealMoments.ts';

export function createReveal(bet: Bet, {isStill}: {isStill: boolean}) {
  const moments = momentsOf(bet);
  const last = moments.length - 1;
  let at = $state(isStill || reducedMotion.matches ? last : 0);
  let wasCutShort = $state(false);
  let cancel = () => {};
  const waitForNext = () => {
    if (at < last)
      cancel = afterPaced(moments[at + 1].after, () => {
        at++;
        waitForNext();
      });
  };
  return {
    bet,
    get moment() {
      return moments[at];
    },
    get isDone() {
      return at === last;
    },
    /** it ended early: the count jumps to its end */
    get wasCutShort() {
      return wasCutShort;
    },
    play: waitForNext,
    finish() {
      cancel();
      if (at === last) return;
      wasCutShort = true;
      at = last;
    },
    stop: () => cancel(),
  };
}
export type Reveal = ReturnType<typeof createReveal>;
