/* A member's season from their own bets: profit by week, and the trophies those weeks and bets have earned. */
import {isUnsettled} from './limits.ts';
import {parlayPrice} from './odds.ts';
import {championOf, isCountedWeek, REGULAR_WEEKS} from './season.ts';
import {ledgerFor, summarizeWeek, type WeekSummary} from './settlement.ts';
import type {AmericanPrice, Bet, PlayoffMatch, Week} from './types.ts';

/** a win at this price or longer is a longshot */
export const LONGSHOT_PRICE = 500;
/** a parlay of this many winning legs is one to keep */
export const PARLAY_TROPHY_LEGS = 3;

/** a week so far, chips on open bets left out: they are neither won nor lost yet */
export function settledWeek(memberId: string, weekId: string, bets: readonly Bet[]): WeekSummary {
  const settled = bets.filter((bet) => !isUnsettled(bet));
  return summarizeWeek(
    memberId,
    weekId,
    settled,
    settled.flatMap((bet) => ledgerFor(bet, [], 0)),
  );
}

export interface SeasonWeek {
  number: number;
  weekId: string;
  when: 'past' | 'now' | 'ahead';
  isCounted: boolean;
  settledBets: number;
  /** null: not played yet, or not all of its bets are at hand */
  profit: number | null;
}

/**
 * Every week of the season, played or not. `bets`: newest first; when they are not all of them (`isWhole` false), the
 * week of the oldest one and those before it are unknown rather than wrong.
 */
export function seasonWeeks(memberId: string, week: Week, bets: readonly Bet[], isWhole: boolean): SeasonWeek[] {
  const numberOf = (weekId: string | undefined) => Number(weekId?.slice(weekId.lastIndexOf('-w') + 2) ?? 0);
  const firstWhole = isWhole ? 1 : numberOf(bets.at(-1)?.weekId) + 1;
  return Array.from({length: Math.max(REGULAR_WEEKS, week.number)}, (_, index): SeasonWeek => {
    const number = index + 1;
    const when = number < week.number ? 'past' : number === week.number ? 'now' : 'ahead';
    const weekId = when === 'now' ? week.id : `${week.seasonId}-w${number}`;
    const summary = settledWeek(memberId, weekId, bets);
    const isKnown = when !== 'ahead' && number >= firstWhole;
    return {
      number,
      weekId,
      when,
      isCounted: isKnown && isCountedWeek(summary),
      settledBets: isKnown ? summary.settledBets : 0,
      profit: isKnown ? summary.profit : null,
    };
  });
}

/** real bets that won, the most profit first */
const wins = (bets: readonly Bet[]) =>
  bets
    .filter((bet) => bet.status === 'won' && !bet.isPractice)
    .sort((a, b) => b.payout - b.stake - (a.payout - a.stake) || b.placedAt - a.placedAt);

export const bestWin = (bets: readonly Bet[]): Bet | null => wins(bets)[0] ?? null;

export function betRecord(bets: readonly Bet[]): {wins: number; losses: number; pushes: number} {
  const count = (status: Bet['status']) => bets.filter((bet) => bet.status === status && !bet.isPractice).length;
  return {wins: count('won'), losses: count('lost'), pushes: count('push')};
}

const wonLegs = (bet: Bet) => bet.legs.filter((leg) => leg.result === 'won');
/** the price a winner was paid at: pushed and voided legs drop out */
export const wonPrice = (bet: Bet): AmericanPrice => parlayPrice(wonLegs(bet).map((leg) => leg.price));

export type HonourKind = 'champion' | 'playoffs' | 'bestWeek' | 'longshot' | 'parlay' | 'allIn';
export interface Honour {
  kind: HonourKind;
  isEarned: boolean;
  /** the bet that earned it, if a bet did */
  bet: Bet | null;
  /** the week that earned it, if a week did */
  week: SeasonWeek | null;
}

/** the season's trophies, in the order they stand in the case, earned or not */
export function seasonHonours(
  memberId: string,
  bets: readonly Bet[],
  weeks: readonly SeasonWeek[],
  bracket: readonly PlayoffMatch[],
): Honour[] {
  const seasonBets = wins(bets.filter((bet) => weeks.some((week) => week.weekId === bet.weekId)));
  const longshot = seasonBets
    .filter((bet) => wonLegs(bet).length > 0 && wonPrice(bet) >= LONGSHOT_PRICE)
    .sort((a, b) => wonPrice(b) - wonPrice(a))[0];
  const parlay = seasonBets
    .filter((bet) => wonLegs(bet).length >= PARLAY_TROPHY_LEGS)
    .sort((a, b) => wonLegs(b).length - wonLegs(a).length)[0];
  const best = weeks
    .filter((week) => week.when === 'past' && week.isCounted && (week.profit ?? 0) > 0)
    .sort((a, b) => b.profit! - a.profit!)[0];
  const isInBracket = bracket.some((match) => match.higherSeedId === memberId || match.lowerSeedId === memberId);
  const honour = (kind: HonourKind, isEarned: boolean, of: Partial<Honour> = {}): Honour => ({
    kind,
    isEarned,
    bet: null,
    week: null,
    ...of,
  });
  const fromBet = (kind: HonourKind, bet: Bet | undefined) => honour(kind, !!bet, {bet: bet ?? null});
  return [
    honour('bestWeek', !!best, {week: best ?? null}),
    fromBet('longshot', longshot),
    fromBet('parlay', parlay),
    fromBet(
      'allIn',
      seasonBets.find((bet) => bet.isAllIn),
    ),
    honour('playoffs', isInBracket),
    honour('champion', championOf(bracket) === memberId),
  ];
}
