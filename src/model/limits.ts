/* The house limits (docs/architecture.md), and how much of each a member has used this week. */
import {BOOST_PERCENT, profitOf} from './odds.ts';
import type {Bet, BetLeg, BetStatus, PropStat} from './types.ts';

export const WEEKLY_BANKROLL = 1000;
export const MIN_STAKE = 25;
/** chips one member may have on one game in a week, counting every bet and parlay that touches it */
export const GAME_LIMIT = 250;
export const LIVE_GAME_LIMIT = 100;
export const BOOSTS_PER_WEEK = 3;
export const ALL_INS_PER_WEEK = 1;
export const MAX_LEGS = 6;
/** settled bets that make a week count */
export const BETS_FOR_A_COUNTED_WEEK = 5;
/**
 * and their `countingChips`, added up. Without them, betting next to nothing beats everyone who loses normally; counting
 * whole stakes, five bets on huge favorites risk next to nothing and win too often (scripts/simulate-season.js).
 */
export const CHIPS_FOR_A_COUNTED_WEEK = 600;
/** how many bets voided after betting closed may stand in for settled ones, a week */
export const LATE_VOIDS_THAT_COUNT = 2;
export {BOOST_PERCENT};

/**
 * What a bet adds to the chips a week needs: its stake, or what it would win if that is less. 100 chips at -500 add 20,
 * at -110 90, at +150 100. Known when the bet is placed and the same however it ends: a parlay goes by the price it was
 * taken at, and a boost adds nothing. Each bet rounds down to a whole chip, as payouts do, so a week's sum is whole and
 * a counter shows exactly what the rule compares.
 */
export function countingChips({stake, legs}: {stake: number; legs: readonly Pick<BetLeg, 'price'>[]}): number {
  return Math.min(
    stake,
    profitOf(
      stake,
      legs.map((leg) => leg.price),
    ),
  );
}
export const countingChipsOf = (bets: readonly Parameters<typeof countingChips>[0][]): number =>
  bets.reduce((sum, bet) => sum + countingChips(bet), 0);

const DECIDED: readonly BetStatus[] = ['won', 'lost', 'push'];
type CountableBet = Pick<Bet, 'status' | 'settledAt' | 'legs'> & {stake: number | null; isPractice: boolean | null};

/**
 * What a week has towards its five bets and 600 chips: every bet won, lost or pushed, and up to two voided once betting
 * had closed, which nobody could replace. Two, the biggest, because a void risks nothing: a week needs three bets that did.
 * A bet placed after the score is never one of them, nor a rejected or practice one. `isLookingAhead`: also what is still
 * running, as if it had settled. The server, the week's table and the counter on Home all ask here.
 */
export function countedOn(
  weekBets: readonly CountableBet[],
  bettingClosesAt: number,
  {isLookingAhead = false} = {},
): {settledBets: number; countingChips: number} {
  const chipsOf = ({stake, legs}: CountableBet) => countingChips({stake: stake ?? 0, legs});
  const counted = weekBets.filter((bet) => !bet.isPractice);
  const settled = counted.filter((bet) => DECIDED.includes(bet.status) || (isLookingAhead && isUnsettled(bet)));
  // with nothing else settled the week is a missed one, as it was before the void
  const lateVoids = settled.length
    ? counted
        .filter(
          ({status, settledAt, legs}) =>
            status === 'void' &&
            settledAt !== null &&
            settledAt >= bettingClosesAt &&
            !legs.some((leg) => leg.isPastPosted),
        )
        .sort((a, b) => chipsOf(b) - chipsOf(a))
        .slice(0, LATE_VOIDS_THAT_COUNT)
    : [];
  const all = [...settled, ...lateVoids];
  return {settledBets: all.length, countingChips: all.reduce((sum, bet) => sum + chipsOf(bet), 0)};
}

/** a bet that never stood (or was called off) uses up nothing: not a limit, a boost, or the All In */
export function isStanding(bet: Pick<Bet, 'status'>): boolean {
  return bet.status !== 'void' && bet.status !== 'rejected';
}

const UNSETTLED: readonly BetStatus[] = ['pending', 'oddsChanged', 'open'];
export function isUnsettled(bet: Pick<Bet, 'status'>): boolean {
  return UNSETTLED.includes(bet.status);
}

/**
 * Out for the week: too few chips for the smallest bet, and nothing left that could bring some back. From here on every
 * bet is a practice bet.
 */
export function isBroke(bankroll: number, weekBets: readonly Bet[]): boolean {
  return bankroll < MIN_STAKE && !weekBets.some((bet) => !bet.isPractice && isUnsettled(bet));
}

const boostedBets = (weekBets: readonly Bet[]) =>
  weekBets.filter((bet) => !bet.isPractice && isStanding(bet) && bet.boostPercent > 0);

/** the week's boosted game takes one boost of its own, on top of the three: the first one used on it is that one */
export function isGameBoostLeft(weekBets: readonly Bet[], boostedGameId: string | null): boolean {
  if (boostedGameId === null) return false;
  return !boostedBets(weekBets).some((bet) => bet.legs.some((leg) => leg.gameId === boostedGameId));
}

/** of the three that go on any game */
export function boostsLeft(weekBets: readonly Bet[], boostedGameId: string | null): number {
  const isGameBoostUsed = boostedGameId !== null && !isGameBoostLeft(weekBets, boostedGameId);
  return Math.max(0, BOOSTS_PER_WEEK - boostedBets(weekBets).length + Number(isGameBoostUsed));
}

/** how many more boosts a member can put on this game */
export function boostsLeftOn(gameId: string, weekBets: readonly Bet[], boostedGameId: string | null): number {
  const isGameBoost = gameId === boostedGameId && isGameBoostLeft(weekBets, boostedGameId);
  return boostsLeft(weekBets, boostedGameId) + Number(isGameBoost);
}

export function allInsLeft(weekBets: readonly Bet[]): number {
  const used = weekBets.filter((bet) => !bet.isPractice && isStanding(bet) && bet.isAllIn).length;
  return Math.max(0, ALL_INS_PER_WEEK - used);
}

/** chips already on a game. An All In is outside the per-game limit, but never outside the live one. */
export function chipsOnGame(weekBets: readonly Bet[], gameId: string): {all: number; live: number} {
  let all = 0;
  let live = 0;
  for (const bet of weekBets) {
    if (!isStanding(bet)) continue;
    const leg = bet.legs.find((candidate) => candidate.gameId === gameId);
    if (!leg) continue;
    if (!bet.isAllIn) all += bet.stake;
    if (leg.phase === 'live') live += bet.stake;
  }
  return {all, live};
}

/**
 * What one more bet may still put on a game before its limit. `sameKindBets`: the week's practice bets, or its counted
 * ones: the two never share a limit. An All In has only the live limit.
 */
export function roomOnGame(sameKindBets: readonly Bet[], gameId: string, isLive: boolean): number {
  const {all, live} = chipsOnGame(sameKindBets, gameId);
  return Math.max(0, Math.min(GAME_LIMIT - all, isLive ? LIVE_GAME_LIMIT - live : GAME_LIMIT));
}

/** stats that are part of another: a player cannot pass the small line without nearing the big one */
const PARTS_OF: Partial<Record<PropStat, readonly PropStat[]>> = {
  pointsReboundsAssists: ['points', 'rebounds', 'assists', 'threes'],
  points: ['threes'],
  totalBases: ['hits', 'homeRuns'],
  hits: ['homeRuns'],
};
function areTiedStats(a: PropStat, b: PropStat): boolean {
  return a === b || !!PARTS_OF[a]?.includes(b) || !!PARTS_OF[b]?.includes(a);
}

type SidePick = Pick<BetLeg, 'gameId' | 'marketKind' | 'side' | 'prop'>;
const isOnAWinner = (leg: SidePick) => leg.marketKind === 'moneyline' || leg.marketKind === 'spread';

/**
 * Do two picks back opposite sides of the same thing, at any line and any price, pregame or live? The moneyline and the
 * spread are one question (which team), and so are a player's points and points + rebounds + assists. With one
 * direction allowed on each question, some result always loses every bet on the game, so no mix of bets, parlays, tails
 * and boosts can be sure of a profit.
 */
export function areOpposite(a: SidePick, b: SidePick): boolean {
  if (a.gameId !== b.gameId) return false;
  if (isOnAWinner(a) && isOnAWinner(b)) return a.side !== b.side;
  if (a.marketKind !== b.marketKind) return false;
  if (a.marketKind === 'total') return a.side !== b.side;
  if (!a.prop || !b.prop || a.prop.playerId !== b.prop.playerId) return false;
  return (a.side === 'under') !== (b.side === 'under') && areTiedStats(a.prop.stat, b.prop.stat);
}
