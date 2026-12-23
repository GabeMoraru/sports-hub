/* A card that is over, read game by game: a lamp behind each right pick, the run counting along. Misses are as quick as a
   blink, and the wait before the last game is the same whichever way it went. Create it while a component is being made;
   `skip()` ends it, `start()` plays it (again). */
import {afterPaced} from '../../../kit/pace.svelte.ts';
import {reducedMotion} from '../../../kit/motion.ts';
import {sideOn} from '../../../app/dailyCard.svelte.ts';
import {isCleanCard, isDecided, type DailyCard} from '../../../model/dailyCard.ts';

const BEFORE_FIRST_MS = 650;
const AFTER_RIGHT_MS = 430;
const AFTER_MISS_MS = 230;
/** a game that is off the card, or that I left alone */
const AFTER_NOTHING_MS = 110;
const HELD_BEFORE_LAST_MS = 420;
/** what fills the card again waits for the last light, and for a clean card's own moment */
const SETTLES_AFTER_MS = 500;
const SETTLES_AFTER_CLEAN_MS = 1500;

export function createReading(card: DailyCard, memberId: string, onend: () => void) {
  /** by game, in order: null where nothing counts */
  const picks = card.games.map((game) => (isDecided(game) && sideOn(game) ? sideOn(game) === game.result : null));
  const last = picks.findLastIndex((isRight) => isRight !== null);
  const runBefore = card.runsBefore[memberId] ?? 0;
  /** the run after each game */
  const runs = picks.reduce<number[]>((all, isRight) => {
    const run = all.at(-1) ?? runBefore;
    return [...all, isRight === null ? run : isRight ? run + 1 : 0];
  }, []);
  const isClean = isCleanCard(card, memberId);
  let read = $state(0);
  let isSettled = $state(false);
  let cancel = () => {};

  function finish({isAtOnce = true} = {}) {
    cancel();
    read = picks.length;
    if (isAtOnce) isSettled = true;
    else cancel = afterPaced(isClean ? SETTLES_AFTER_CLEAN_MS : SETTLES_AFTER_MS, () => (isSettled = true));
    onend();
  }
  function next() {
    const isRight = picks[read++];
    if (read >= picks.length) return finish({isAtOnce: false});
    const pause = isRight === null ? AFTER_NOTHING_MS : isRight ? AFTER_RIGHT_MS : AFTER_MISS_MS;
    cancel = afterPaced(pause + (read === last ? HELD_BEFORE_LAST_MS : 0), next);
  }
  $effect(() => () => cancel());
  return {
    card,
    isClean,
    right: picks.filter((isRight) => isRight).length,
    counted: picks.filter((isRight) => isRight !== null).length,
    get read() {
      return read;
    },
    get run() {
      return read ? runs[read - 1] : runBefore;
    },
    get isOver() {
      return read >= picks.length;
    },
    /** who took what may show again: until then the card stays short, so that all of it is in sight */
    get isSettled() {
      return isSettled;
    },
    start() {
      cancel();
      if (reducedMotion.matches) return finish();
      read = 0;
      isSettled = false;
      cancel = afterPaced(BEFORE_FIRST_MS, next);
    },
    skip: () => finish(),
  };
}
export type Reading = ReturnType<typeof createReading>;
