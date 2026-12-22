/* How results that waited are dealt. A few are shown one by one. More than that, the ordinary ones are dealt together,
   losses and all, and only the wins worth stopping for get a show of their own. */
import type {Bet} from './types.ts';
import {betProfit, winSizeOf, type WinSize} from './winSize.ts';

/** up to this many are shown one by one */
export const MOST_SHOWN_ONE_BY_ONE = 4;
/** the shows a longer run may still hold */
export const MOST_SHOWS_IN_A_RUN = 3;

const WEIGHT: Record<WinSize, number> = {nod: 0, payday: 1, event: 2};
const weightOf = (bet: Bet) => WEIGHT[winSizeOf(bet) ?? 'nod'];

export interface ResultsDeal {
  /** dealt together, in the order they came */
  run: Bet[];
  /** one by one, the biggest last */
  shows: Bet[];
}

export function dealResults(bets: readonly Bet[]): ResultsDeal {
  if (bets.length <= MOST_SHOWN_ONE_BY_ONE) return {run: [], shows: [...bets]};
  const shows = bets
    .filter((bet) => weightOf(bet) > 0)
    .sort((a, b) => weightOf(a) - weightOf(b) || betProfit(a) - betProfit(b))
    .slice(-MOST_SHOWS_IN_A_RUN);
  return {run: bets.filter((bet) => !shows.includes(bet)), shows};
}
