/* Plays a bet's moments on the app's paced clock. `finish()` goes straight to the end; `isStill` starts there (a result
   seen before, or reduced motion). */
import {untrack} from 'svelte';
import {reducedMotion} from '../../../kit/motion.ts';
import {afterPaced} from '../../../kit/pace.svelte.ts';
import type {Bet} from '../../../model/types.ts';
import {isPhotoFinish, legCover} from '../../../model/legCover.ts';
import {gameById, hub} from '../../../app/hub.svelte.ts';
import {followersOf} from '../../../model/follows.ts';
import {momentsOf} from './revealMoments.ts';

export function createReveal(bet: Bet, {isStill, hasWall}: {isStill: boolean; hasWall: () => boolean}) {
  const followers = followersOf(bet.id, hub.otherBets ?? []);
  const hasCompany = followers.tailed.length + followers.faded.length > 0;
  const moments = momentsOf(bet, (leg) => isPhotoFinish(legCover(leg, gameById(leg.gameId))), hasCompany);
  const last = moments.length - 1;
  let at = $state(isStill || reducedMotion.matches ? last : 0);
  let wasCutShort = $state(false);
  let isWithoutWall = $state(false);
  let cancel = () => {};
  const waitForNext = () => {
    if (at < last)
      cancel = afterPaced(moments[at + 1].after, () => {
        at++;
        // no big board to fall over it: the ticket stays, and is paid at once
        if (moments[at].isWalled && !moments[at].isPaid && !hasWall()) {
          isWithoutWall = true;
          at++;
        }
        waitForNext();
      });
  };
  return {
    bet,
    /** who was on this bet with me, or against it */
    followers,
    /** it started at its end: nothing on it moves */
    startsAtEnd: untrack(() => at === last),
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
    /** an event, on a phone that can't draw its big board (or has not loaded it yet) */
    get isWithoutWall() {
      return isWithoutWall;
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
