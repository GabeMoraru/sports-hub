/* How big a win is, and so how much is made of it: a short favorite gets a nod, a good win a payday, and one the whole
   room should hear about an event. An All In that hits is always one; so is a long price with real chips on it. */
import {BIG_WIN_PRICE, BIG_WIN_PROFIT} from './feed.ts';
import {formatPrice, payoutOf, priceOf, pricesOf} from './odds.ts';
import type {Bet} from './types.ts';

export type WinSize = 'nod' | 'payday' | 'event';
/** the least profit that is more than a nod, and that a long price needs to be an event */
export const PAYDAY_PROFIT = 100;

/** what a settled bet did to the bankroll */
export function betProfit({status, payout, stake}: Pick<Bet, 'status' | 'payout' | 'stake'>): number {
  if (status === 'won') return payout - stake;
  return status === 'lost' ? -stake : 0;
}

const wonLegs = (bet: Pick<Bet, 'legs'>) => bet.legs.filter((leg) => leg.result === 'won');
/** the price that came in: a pushed or voided leg drops out of it, and the boost is left aside */
export const wonPrice = (bet: Pick<Bet, 'legs' | 'sameGamePrice'>) => priceOf(bet, wonLegs(bet));

type SizedBet = Pick<Bet, 'status' | 'payout' | 'stake' | 'isAllIn' | 'isPractice' | 'legs' | 'sameGamePrice'>;
/** null unless it won. Practice never counts, so it is never more than a nod. */
export function winSizeOf(bet: SizedBet): WinSize | null {
  if (bet.status !== 'won') return null;
  if (bet.isPractice) return 'nod';
  const profit = betProfit(bet);
  const isLongPrice = wonPrice(bet) >= BIG_WIN_PRICE;
  if (bet.isAllIn || profit >= BIG_WIN_PROFIT || (isLongPrice && profit >= PAYDAY_PROFIT)) return 'event';
  return isLongPrice || profit >= PAYDAY_PROFIT ? 'payday' : 'nod';
}

/** an event in two short lines, as the big board posts it: what makes it one, then how it went */
export function eventWords(
  bet: Pick<Bet, 'legs' | 'sameGamePrice' | 'isAllIn' | 'payout'>,
): [headline: string, under: string] {
  const won = wonLegs(bet).length;
  if (bet.isAllIn) return ['ALL IN', 'HIT'];
  if (won > 1) return [`${won} FOR ${won}`, formatPrice(wonPrice(bet))];
  if (wonPrice(bet) >= BIG_WIN_PRICE) return [formatPrice(wonPrice(bet)), 'HIT'];
  return ['PAID', bet.payout.toLocaleString('en-US')];
}

/** what a parlay's first `legs` legs have made of the stake: what rides on the next one */
export function ridingAfter(bet: Pick<Bet, 'legs' | 'sameGamePrice' | 'stake' | 'boostPercent'>, legs: number): number {
  const won = bet.legs.slice(0, legs).filter((leg) => leg.result === 'won');
  return payoutOf(bet.stake, pricesOf(bet, won), bet.boostPercent);
}
