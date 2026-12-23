/* Whether a score has just carried one of my open legs across its line (src/model/swing.ts), for what shows that leg. */
import {haptic} from '../kit/haptics.ts';
import {legProgress} from '../model/progress.ts';
import {propProgress} from '../model/propProgress.ts';
import {lookForSwing, type Swing, type SwingLook} from '../model/swing.ts';
import type {BetLeg} from '../model/types.ts';
import {serverNow} from './clock.svelte.ts';
import {gameById, hub, statsOf} from './hub.svelte.ts';

/** two tickets one score has carried over are one moment to a thumb */
const ONE_MOMENT_MS = 1000;
let feltAt = 0;

/** Looks at a leg each time it is called, inside an effect, and says what has happened since the last time. */
export function watchForSwing(): (leg: BetLeg) => Swing | null {
  let before: SwingLook | null = null;
  return (leg) => {
    const {gameId} = leg;
    const game = gameById(gameId);
    const stats = statsOf(leg);
    const points = game && (game.homeScore ?? 0) + (game.awayScore ?? 0);
    const {look, swing} = lookForSwing(before, {
      state: legProgress(leg, game, stats).state,
      counted: leg.prop ? (propProgress(leg, stats)?.value ?? null) : points,
      isFollowed:
        game?.state === 'live' && !hub.isOffline && !hub.isStale && !!hub.liveMarkets[gameId] && !hub.quietLive[gameId],
      at: serverNow(),
    });
    before = look;
    if (swing === 'across' && Date.now() - feltAt > ONE_MOMENT_MS) {
      feltAt = Date.now();
      haptic();
    }
    return swing;
  };
}
