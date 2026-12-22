/* Many results at once: a run of tickets dealt onto one pile, the first few slow enough to follow, then faster, about
   four seconds however many there are. `onDealt` hears each one as it lands. `finish()` deals the rest at once. */
import {reducedMotion} from '../../../kit/motion.ts';
import {afterPaced} from '../../../kit/pace.svelte.ts';
import type {Bet} from '../../../model/types.ts';

const OPENING_MS = 420;
const SLOW_CARDS = 3;
const SLOW_CARD_MS = 420;
const REST_MS = 2600;
const CARD_MS = {least: 90, most: 300};
const LAST_LOOK_MS = 450;

export function createRun(bets: readonly Bet[], onDealt: (bet: Bet) => void) {
  let dealt = $state(0);
  let isDone = $state(false);
  let cancel = () => {};
  const cardMs = Math.min(CARD_MS.most, Math.max(CARD_MS.least, REST_MS / Math.max(1, bets.length - SLOW_CARDS)));
  function deal() {
    onDealt(bets[dealt]);
    dealt++;
    if (dealt === bets.length) cancel = afterPaced(LAST_LOOK_MS, () => (isDone = true));
    else cancel = afterPaced(dealt < SLOW_CARDS ? SLOW_CARD_MS : cardMs, deal);
  }
  function finish() {
    cancel();
    bets.slice(dealt).forEach(onDealt);
    dealt = bets.length;
    isDone = true;
  }
  return {
    bets,
    get dealt() {
      return dealt;
    },
    get isDone() {
      return isDone;
    },
    play() {
      if (reducedMotion.matches) finish();
      else cancel = afterPaced(OPENING_MS, deal);
    },
    finish,
    stop: () => cancel(),
  };
}
export type Run = ReturnType<typeof createRun>;
