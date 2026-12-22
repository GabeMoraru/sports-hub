/* The house limits (docs/architecture.md), and how much of each a member has used this week. */
import {BOOST_PERCENT} from './odds.ts';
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
 * and the chips on them, added up. Without it, betting next to nothing beats everyone who loses normally and wins half
 * again its share of titles; at 750 it wins its fair share (scripts/simulate-season.js).
 */
export const CHIPS_FOR_A_COUNTED_WEEK = 750;
export {BOOST_PERCENT};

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
