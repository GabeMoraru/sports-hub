/* How big a bet is, as it is placed, and so how much is made of taking it: by what it puts at risk, or what it would win by
   the same marks as a win is sized (winSize.ts). An All In has a show of its own. */
import {BIG_WIN_PROFIT} from './feed.ts';
import {profitOf} from './odds.ts';
import {PAYDAY_PROFIT} from './winSize.ts';

export type PlacedSize = 'small' | 'solid' | 'big' | 'allIn';
/** a tenth and a fifth of the week's bankroll */
const SOLID_STAKE = 100;
const BIG_STAKE = 200;

export function placedSizeOf({stake, price, isAllIn}: {stake: number; price: number; isAllIn: boolean}): PlacedSize {
  if (isAllIn) return 'allIn';
  const toWin = profitOf(stake, [price]);
  if (stake >= BIG_STAKE || toWin >= BIG_WIN_PROFIT) return 'big';
  return stake >= SOLID_STAKE || toWin >= PAYDAY_PROFIT ? 'solid' : 'small';
}
