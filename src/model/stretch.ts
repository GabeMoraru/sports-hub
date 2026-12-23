/* The home stretch: betting is closed and the last games decide the week. Two numbers, never mixed up: the profit that is
   settled (`profitAsItStands`, where a riding chip is neither won nor lost), and what it would be if every game ended on
   the score it has now. Also what one more score would do to the places, and how the week got here. */
import {isUnsettled} from './limits.ts';
import {payoutOf, pricesOf} from './odds.ts';
import {legProgress} from './progress.ts';
import type {WeekRow} from './table.ts';
import type {BetLeg, Game, League, PlayerStats} from './types.ts';
import type {PublicBet} from './visibility.ts';

/** what is known of the games now: a phone's own copy, or the same with a play added (`withPlay`) */
export interface GamesNow {
  gameOf: (gameId: string) => Game | null;
  statsOf: (leg: BetLeg) => PlayerStats | null;
}

/** riding: it can't be told yet (a game to come, a player whose number is not known), so its chips stay where they are */
export type BetNowState = 'winning' | 'losing' | 'level' | 'riding';
export interface BetNow {
  state: BetNowState;
  /** chips it would give back, stake included */
  returns: number;
}

/** an open bet if every game ended on the score it has now */
export function betIfEndedNow(bet: PublicBet, {gameOf, statsOf}: GamesNow): BetNow {
  const stake = bet.stake ?? 0;
  if (bet.status !== 'open') return {state: 'riding', returns: stake};
  const legs = bet.legs.map((leg) => ({leg, state: legProgress(leg, gameOf(leg.gameId), statsOf(leg)).state}));
  const has = (...states: string[]) => legs.some(({state}) => states.includes(state));
  if (has('lost', 'behind')) return {state: 'losing', returns: 0};
  if (has('scheduled', 'unmeasured')) return {state: 'riding', returns: stake};
  // a leg on the number drops out of the price, as it would at the final
  const ahead = legs.filter(({state}) => state === 'ahead' || state === 'won');
  if (!ahead.length) return {state: 'level', returns: stake};
  const prices = pricesOf(
    bet,
    ahead.map(({leg}) => leg),
  );
  return {state: 'winning', returns: payoutOf(stake, prices, bet.boostPercent)};
}

export interface Runner {
  memberId: string;
  /** `profitAsItStands`: what every other screen calls the profit */
  settled: number;
  /** the profit if every game ended now */
  now: number;
  /** by `now`, among the weeks that count; null for one that can't */
  place: number | null;
  isTied: boolean;
  /** chips on bets still open */
  riding: number;
  bets: {bet: PublicBet; now: BetNow}[];
}

/** everyone whose profit is known, first place first. `rows`: the closed week's table, which breaks ties in its order */
export function stretchField(rows: readonly WeekRow[], bets: readonly PublicBet[], games: GamesNow): Runner[] {
  const known = rows.filter((row) => row.profit !== null);
  const runners = known.map((row): Runner & {canCount: boolean} => {
    const open = bets
      .filter((bet) => bet.memberId === row.memberId && !bet.isPractice && isUnsettled(bet))
      .map((bet) => ({bet, now: betIfEndedNow(bet, games)}));
    const change = open.reduce((sum, {bet, now}) => sum + now.returns - (bet.stake ?? 0), 0);
    return {
      memberId: row.memberId,
      settled: row.profit!,
      now: row.profit! + change,
      place: null,
      isTied: false,
      riding: row.riding ?? 0,
      bets: open,
      canCount: row.canCount,
    };
  });
  const field = runners.sort((a, b) => Number(b.canCount) - Number(a.canCount) || b.now - a.now);
  const counted = field.filter((runner) => runner.canCount);
  for (const runner of counted) {
    runner.place = counted.findIndex((one) => one.now === runner.now) + 1;
    runner.isTied = counted.some((one) => one !== runner && one.now === runner.now);
  }
  return field.map(({canCount: _canCount, ...runner}) => runner);
}

// ---- one play

export interface Play {
  side: 'home' | 'away';
  points: number;
  name: string;
}
/** the scores worth asking about, the smaller first */
const PLAYS: Record<League, [points: number, name: string][]> = {
  nfl: [
    [3, 'field goal'],
    [7, 'touchdown'],
  ],
  ncaaf: [
    [3, 'field goal'],
    [7, 'touchdown'],
  ],
  nba: [
    [2, 'basket'],
    [3, 'three'],
  ],
  ncaab: [
    [2, 'basket'],
    [3, 'three'],
  ],
  mlb: [
    [1, 'run'],
    [2, 'two-run homer'],
  ],
};
export const playsIn = ({league}: Pick<Game, 'league'>): Play[] =>
  (['away', 'home'] as const).flatMap((side) => PLAYS[league].map(([points, name]) => ({side, points, name})));

/** what a score that just came in was; null when the points don't say (a safety, two scores in one reading) */
export function playOf({league}: Pick<Game, 'league'>, points: number): string | null {
  const isFootball = league === 'nfl' || league === 'ncaaf';
  // the try is often in the same reading
  if (isFootball && points >= 6 && points <= 8) return 'touchdown';
  if (isFootball) return points === 3 ? 'field goal' : null;
  return league === 'mlb' ? (points === 1 ? 'run' : null) : points === 3 ? 'three' : points === 2 ? 'basket' : null;
}

export const withPlay = (game: Game, {side, points}: Pick<Play, 'side' | 'points'>): Game => ({
  ...game,
  homeScore: (game.homeScore ?? 0) + (side === 'home' ? points : 0),
  awayScore: (game.awayScore ?? 0) + (side === 'away' ? points : 0),
});

/** the games as they are, with one of them replaced */
export const gamesWith = ({gameOf, statsOf}: GamesNow, changed: Game): GamesNow => ({
  gameOf: (gameId) => (gameId === changed.id ? changed : gameOf(gameId)),
  statsOf,
});

export interface PlaceChange {
  memberId: string;
  from: number;
  to: number;
}
/** who has another place in `after`, the best new place first */
export function placeChanges(before: readonly Runner[], after: readonly Runner[]): PlaceChange[] {
  return after.flatMap(({memberId, place}) => {
    const from = before.find((one) => one.memberId === memberId)?.place ?? null;
    return from === null || place === null || from === place ? [] : [{memberId, from, to: place}];
  });
}

// ---- how the week got here, and how it ends

export interface ReplayStep {
  /** when the last of its bets settled */
  at: number;
  /** everyone's profit after it */
  profits: Record<string, number>;
}
/**
 * The week from level, bet by settled bet, in at most `mostSteps` steps. It ends on each runner's settled profit whatever
 * the bets add up to (a correction is in the bankroll alone).
 */
export function weekReplay(
  runners: readonly Pick<Runner, 'memberId' | 'settled'>[],
  bets: readonly PublicBet[],
  mostSteps: number,
): ReplayStep[] {
  const settled = bets
    .filter((bet) => !bet.isPractice && bet.settledAt !== null && (bet.status === 'won' || bet.status === 'lost'))
    .sort((a, b) => a.settledAt! - b.settledAt!);
  const times = [...new Set(settled.map((bet) => bet.settledAt!))];
  const steps = Math.min(mostSteps, times.length);
  const profits: Record<string, number> = Object.fromEntries(runners.map(({memberId}) => [memberId, 0]));
  let next = 0;
  return Array.from({length: steps}, (_, index): ReplayStep => {
    const at = times[Math.ceil(((index + 1) * times.length) / steps) - 1];
    for (; next < settled.length && settled[next].settledAt! <= at; next++) {
      const {memberId, status, payout, stake} = settled[next];
      if (memberId in profits) profits[memberId] += status === 'won' ? (payout ?? 0) - (stake ?? 0) : -(stake ?? 0);
    }
    if (index === steps - 1) for (const {memberId, settled: truth} of runners) profits[memberId] = truth;
    return {at, profits: {...profits}};
  });
}

const OVER: readonly Game['state'][] = ['final', 'canceled', 'postponed'];
/** racing: a game can still move it. settling: the last one is over, its bets not graded yet. over: nothing is open. */
export type StretchPhase = 'racing' | 'settling' | 'over';
export function stretchPhase(bets: readonly PublicBet[], gameOf: GamesNow['gameOf']): StretchPhase {
  const open = bets.filter((bet) => !bet.isPractice && isUnsettled(bet));
  if (!open.length) return 'over';
  const isOver = ({gameId, result}: BetLeg) => result !== 'open' || OVER.includes(gameOf(gameId)?.state ?? 'scheduled');
  return open.every((bet) => bet.legs.every(isOver)) ? 'settling' : 'racing';
}
