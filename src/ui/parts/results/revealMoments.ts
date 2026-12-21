/* A settled bet's reveal as a list of moments: the finals turn up on the board, leg by leg; the ticket is stamped or
   torn; a win is counted up on the lamps. Bigger wins get a bigger and longer count; a loss is over in two seconds.
   Plain values: reveal.svelte.ts plays them. */
import {BIG_WIN_PROFIT} from '../../../model/feed.ts';
import type {Bet, BetLeg} from '../../../model/types.ts';

export type WinSize = 'small' | 'medium' | 'big';
const MEDIUM_WIN_PROFIT = 100;

export const profitOf = (bet: Pick<Bet, 'status' | 'payout' | 'stake'>) => {
  if (bet.status === 'won') return bet.payout - bet.stake;
  return bet.status === 'lost' ? -bet.stake : 0;
};

/** null unless it won. An All In that hits is always big; practice never is. */
export function winSizeOf(bet: Pick<Bet, 'status' | 'payout' | 'stake' | 'isAllIn' | 'isPractice'>): WinSize | null {
  if (bet.status !== 'won') return null;
  if (bet.isPractice) return 'small';
  const profit = profitOf(bet);
  if (bet.isAllIn || profit >= BIG_WIN_PROFIT) return 'big';
  return profit >= MEDIUM_WIN_PROFIT ? 'medium' : 'small';
}
export const COUNT_MS: Record<WinSize, number> = {small: 650, medium: 1150, big: 2100};

/** the legs worth turning up: up to the one that sank it; none when the bet never stood */
export function legsToShow(bet: Pick<Bet, 'legs' | 'status'>): BetLeg[] {
  if (bet.status === 'rejected' || bet.status === 'void') return [];
  const sunkAt = bet.legs.findIndex((leg) => leg.result === 'lost');
  return bet.status === 'lost' && sunkAt >= 0 ? bet.legs.slice(0, sunkAt + 1) : bet.legs;
}

export interface RevealMoment {
  /** ms after the moment before */
  after: number;
  /** which of legsToShow is on the board, whether its final is up, and how many are marked won or lost */
  leg: number;
  isPosted: boolean;
  marked: number;
  /** stamped or torn, with the reason beside it */
  isJudged: boolean;
  /** the winnings run up */
  isPaid: boolean;
}

const FIRST_LOOK_MS = 620;
const TURN_LEG_MS = 300;
/** until both finals have landed, and a breath */
const FINALS_MS = 1150;
const LATER_FINALS_MS = 900;
const STAMP_MS = 380;
const ENDING_MS = 620;

export function momentsOf(bet: Bet): RevealMoment[] {
  const legs = legsToShow(bet);
  const start = {leg: 0, isPosted: false, marked: 0, isJudged: false, isPaid: false};
  const moments: RevealMoment[] = [{...start, after: 0}];
  legs.forEach((_, leg) => {
    if (leg) moments.push({...start, leg, marked: leg, after: LATER_FINALS_MS});
    moments.push({...start, leg, marked: leg, isPosted: true, after: leg ? TURN_LEG_MS : FIRST_LOOK_MS});
  });
  const end = {leg: Math.max(0, legs.length - 1), isPosted: legs.length > 0, marked: legs.length, isJudged: true};
  moments.push({...end, isPaid: false, after: legs.length ? FINALS_MS : FIRST_LOOK_MS});
  const size = winSizeOf(bet);
  if (size) moments.push({...end, isPaid: true, after: STAMP_MS});
  // the last one only says it is over
  moments.push({...end, isPaid: !!size, after: size ? COUNT_MS[size] : ENDING_MS});
  return moments;
}
