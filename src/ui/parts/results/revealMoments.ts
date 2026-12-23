/* A settled bet's reveal as a list of moments: each leg's final turns up on the board while the lamps run at its line,
   a winner's last leg held back a little longer; the ticket is stamped or torn; a win is paid out across the counter and
   counted up on the lamps, an event on the big board first. A loss is over in about two seconds.
   Plain values: reveal.svelte.ts plays them. */
import type {Bet, BetLeg} from '../../../model/types.ts';
import {winSizeOf, type WinSize} from '../../../model/winSize.ts';
import {WALL_STANDS_MS} from '../../scenes/payoutTiming.ts';

/** how long the winnings run up; the chips land meanwhile */
export const COUNT_MS: Record<WinSize, number> = {nod: 700, payday: 1400, event: 1700};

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
  /** how long its final takes to turn up, the lamps at its line with it */
  runMs: number;
  /** stamped or torn, with the reason beside it */
  isJudged: boolean;
  /** the big board has fallen over everything */
  isWalled: boolean;
  /** the winnings run up */
  isPaid: boolean;
}

const FIRST_LOOK_MS = 560;
const NEXT_LEG_MS = 260;
/** the last leg of a parlay, before its final: everything rides on it */
const LAST_LEG_MS = 700;
const RUN_MS = {leg: 560, single: 880, lastLeg: 1150};
/** more, for a finish that was in doubt to the end */
const PHOTO_FINISH_MS = 500;
const BREATH_MS = 240;
const STAMP_MS = 420;
const ENDING_MS = 420;

/** a win others were on: their names are punched into it before anything is paid */
const COMPANY_MS = 1500;

/** `isClose`: did this leg finish right at its line? `hasCompany`: someone tailed or faded this bet */
export function momentsOf(bet: Bet, isClose: (leg: BetLeg) => boolean, hasCompany = false): RevealMoment[] {
  const legs = legsToShow(bet);
  const start = {leg: 0, isPosted: false, marked: 0, isJudged: false, isWalled: false, isPaid: false, runMs: 0};
  const moments: RevealMoment[] = [{...start, after: 0}];
  // a loss is not drawn out, however near it came
  const isWon = bet.status === 'won';
  let untilNext = FIRST_LOOK_MS;
  legs.forEach((one, leg) => {
    // by the ticket's own count: a parlay sunk early never had its last leg
    const isLast = leg > 0 && leg === bet.legs.length - 1;
    if (leg) {
      moments.push({...start, leg, marked: leg, after: untilNext});
      untilNext = isLast && isWon ? LAST_LEG_MS : NEXT_LEG_MS;
    }
    const runMs =
      (isLast && isWon ? RUN_MS.lastLeg : bet.legs.length > 1 ? RUN_MS.leg : RUN_MS.single) +
      (isWon && isClose(one) ? PHOTO_FINISH_MS : 0);
    moments.push({...start, leg, marked: leg, isPosted: true, runMs, after: untilNext});
    untilNext = runMs + BREATH_MS;
  });
  const end = {...moments[moments.length - 1], marked: legs.length, isJudged: true};
  moments.push({...end, after: untilNext});
  const size = winSizeOf(bet);
  const untilPaid = hasCompany ? COMPANY_MS : STAMP_MS;
  if (size === 'event') moments.push({...end, isWalled: true, after: untilPaid});
  if (size) moments.push({...end, isPaid: true, after: size === 'event' ? WALL_STANDS_MS : untilPaid});
  // the last one only says it is over
  moments.push({...end, isPaid: !!size, after: size ? COUNT_MS[size] : ENDING_MS});
  return moments;
}
