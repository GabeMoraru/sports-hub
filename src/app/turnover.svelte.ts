/* The turnover of the week, as the signed-in member may see it: offered on Home once betting has closed and until it has
   been watched, and to be watched again until the next week opens. My own results come first: the places would give them
   away. What it tells is worked out in model/turnover.ts, by the show, which is loaded with it. */
import type {PublicBet} from '../model/visibility.ts';
import {hub} from './hub.svelte.ts';
import {hasWatched, isBettingClosed, markBankrollsWatched, markWatched, visibleBets} from './table.svelte.ts';
import {isMyWeekHeld} from './unseenResults.svelte.ts';

const showId = (weekId = hub.week?.id) => 'turnover ' + weekId;
export const hasWatchedTurnoverOf = (weekId: string) => hasWatched(showId(weekId));

/** the week's bets, once everything they say is public; null while loading, and before betting closes */
export function turnoverBets(): PublicBet[] | null {
  if (!isBettingClosed() || !hub.members || Object.keys(hub.bankrolls).length < 2) return null;
  return visibleBets()?.filter((bet) => bet.weekId === hub.week!.id && !bet.isPractice) ?? null;
}

export const hasTurnoverToWatch = () => !hasWatched(showId()) && !!turnoverBets()?.length;
/** Home's turn to offer it: while the week is still being decided, and once my own results are seen */
export const isTurnoverWaiting = () => hub.week?.status === 'bettingClosed' && !isMyWeekHeld() && hasTurnoverToWatch();

/** the slips have turned over: the table need not turn its flaps again */
export function markTurnoverWatched() {
  markWatched(showId());
  markBankrollsWatched();
}
