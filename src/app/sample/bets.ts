/* The sample's bets: open and settled, of every status, at the sample world's prices. */
import {gameLabel, selectionLabel} from '../../model/labels.ts';
import {WEEKLY_BANKROLL} from '../../model/limits.ts';
import {BOOST_PERCENT, payoutOf} from '../../model/odds.ts';
import {ledgerFor} from '../../model/settlement.ts';
import type {Bet, BetLeg, BetStatus, LegResult, PickReason, SelectionSide} from '../../model/types.ts';
import {betIdOf, idOf, ME} from './people.ts';
import {MINUTE} from './world.ts';
import type {SampleWorld} from './world.ts';

export const WEEK_ID = 'sample-w6';
const HOUR = 60 * MINUTE;

export function legFor(world: SampleWorld, marketId: string, side: SelectionSide, result: LegResult = 'open'): BetLeg {
  const market = world.markets.get(marketId);
  const selection = market?.selections.find((one) => one.side === side);
  const game = market && world.games.get(market.gameId);
  if (!market || !selection || !game) throw new Error(`The sample has no ${marketId}:${side}`);
  const {line, price} = selection;
  return {
    gameId: game.id,
    league: game.league,
    marketId,
    marketKind: market.kind,
    phase: market.phase,
    side,
    line,
    price,
    prop: market.prop,
    label: selectionLabel({kind: market.kind, side, line, prop: market.prop}, game),
    gameLabel: gameLabel(game),
    gameStartsAt: game.startsAt,
    result,
  };
}

/** [marketId, side] per leg */
export type Picks = [string, SelectionSide][];

export interface BetOptions {
  boost?: boolean;
  allIn?: boolean;
  shared?: boolean;
  reason?: PickReason;
  /** the id of the bet it follows */
  tailed?: string;
  faded?: string;
  /** how long ago it was placed and, for a settled one, settled */
  placedAgo?: number;
  settledAgo?: number;
}

const LEG_RESULT: Partial<Record<BetStatus, LegResult>> = {won: 'won', lost: 'lost', push: 'push', void: 'void'};

export function sampleBet(
  world: SampleWorld,
  now: number,
  memberId: string,
  name: string,
  picks: Picks,
  stake: number,
  status: BetStatus,
  {boost, allIn, shared, reason, tailed, faded, placedAgo = 5 * HOUR, settledAgo = 30 * HOUR}: BetOptions = {},
): Bet {
  const legs = picks.map(([marketId, side]) => legFor(world, marketId, side, LEG_RESULT[status] ?? 'open'));
  const boostPercent = boost ? BOOST_PERCENT : 0;
  const isSettled = ['won', 'lost', 'push', 'void', 'rejected'].includes(status);
  return {
    id: betIdOf(memberId, name),
    memberId,
    weekId: WEEK_ID,
    legs,
    stake,
    payout: payoutOf(
      stake,
      legs.map((leg) => leg.price),
      boostPercent,
    ),
    boostPercent,
    isAllIn: !!allIn,
    isPractice: false,
    status,
    offeredPrice: null,
    offer: null,
    isShared: !!shared,
    pickReason: reason ?? null,
    tailedBetId: tailed ?? null,
    fadedBetId: faded ?? null,
    placedAt: now - placedAgo,
    acceptedAt: status === 'pending' || status === 'rejected' ? null : now - placedAgo,
    settledAt: isSettled ? now - settledAgo : null,
  };
}

/** what a member's bets have left them this week, by the same ledger the server keeps */
export function chipsAfter(bets: readonly Bet[], memberId: string): number {
  const own = bets.filter((bet) => bet.memberId === memberId && bet.weekId === WEEK_ID);
  return own.flatMap((bet) => ledgerFor(bet, [], 0)).reduce((sum, {chips}) => sum + chips, WEEKLY_BANKROLL);
}

export function myBets(world: SampleWorld, now: number): Bet[] {
  const bet = (name: string, picks: Picks, stake: number, status: BetStatus, options?: BetOptions) =>
    sampleBet(world, now, ME, name, picks, stake, status, options);
  return [
    bet('live-hold', [['nfl-buf-kc:total:live', 'over']], 40, 'pending', {placedAgo: 24_000}),
    bet('live-chiefs', [['nfl-buf-kc:spread:live', 'home']], 60, 'open', {placedAgo: 35 * MINUTE}),
    bet(
      'weekend-parlay',
      [
        ['nfl-dal-phi:moneyline', 'home'],
        ['nba-den-lal:total', 'over'],
        ['ncaab-duke-unc:spread', 'home'],
      ],
      50,
      'open',
      {shared: true, reason: 'myTeam', placedAgo: 3 * HOUR},
    ),
    bet('live-marlow', [['nfl-buf-kc:playerProp:dante-marlow:passingYards:274.5', 'over']], 40, 'open', {
      placedAgo: 4 * HOUR,
    }),
    bet('boosted-knicks', [['nba-bos-ny:moneyline', 'home']], 100, 'open', {
      boost: true,
      tailed: betIdOf(idOf('ParlayPenguin'), 'nba-bos-ny:moneyline'),
    }),
    bet('lions', [['nfl-gb-det:spread', 'home']], 100, 'won', {
      boost: true,
      placedAgo: 40 * HOUR,
      tailed: betIdOf(idOf('ParlayPenguin'), 'nfl-gb-det:spread'),
    }),
    bet('under-cubs', [['mlb-atl-chc:total', 'under']], 60, 'lost', {
      placedAgo: 42 * HOUR,
      faded: betIdOf(idOf('moose'), 'mlb-atl-chc:total'),
    }),
    bet('pushed', [['nfl-gb-det:total', 'over']], 50, 'push', {placedAgo: 44 * HOUR}),
    bet('scratched', [['mlb-atl-chc:moneyline', 'away']], 30, 'void', {placedAgo: 46 * HOUR}),
    bet('locked', [['nba-bos-ny:total:live', 'under']], 25, 'rejected', {placedAgo: 48 * HOUR}),
  ];
}

export function otherBets(world: SampleWorld, now: number): Bet[] {
  const bet = (username: string, picks: Picks, stake: number, status: BetStatus, options?: BetOptions) =>
    sampleBet(world, now, idOf(username), picks[0][0], picks, stake, status, options);
  return [
    bet('ParlayPenguin', [['nba-mia-mil:spread', 'home']], 150, 'open', {shared: true, reason: 'didTheMath'}),
    bet('moose', [['nba-mia-mil:spread', 'home']], 60, 'open', {
      shared: true,
      placedAgo: 2 * HOUR,
      tailed: betIdOf(idOf('ParlayPenguin'), 'nba-mia-mil:spread'),
    }),
    bet('SnackSpread', [['nba-mia-mil:spread', 'home']], 40, 'open', {
      shared: true,
      reason: 'gutFeel',
      placedAgo: HOUR,
    }),
    bet('ChalkWitch', [['nfl-buf-kc:moneyline', 'away']], 100, 'open', {placedAgo: 4 * HOUR}),
    bet('Underdog_Deluxe1', [['nfl-buf-kc:playerProp:micah-stroud:rushingYards:68.5', 'under']], 60, 'open'),
    bet('Underdog_Deluxe1', [['ncaaf-ore-osu:spread', 'home']], 200, 'open'),
    bet('BadBeatBarry', [['nfl-dal-phi:total', 'under']], 1000, 'open', {
      allIn: true,
      shared: true,
      reason: 'fadingThePublic',
    }),
    bet(
      'moose',
      [
        ['nfl-gb-det:moneyline', 'home'],
        ['mlb-atl-chc:spread', 'away'],
      ],
      80,
      'won',
      {settledAgo: 4 * HOUR},
    ),
    bet('zed', [['nfl-gb-det:spread', 'away']], 250, 'lost', {settledAgo: 4 * HOUR}),
  ];
}
