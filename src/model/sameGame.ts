/* Same game parlays: which two picks of one game may share a ticket, and at what price. Picks that tend to come in
   together must pay less than two separate games would. How much less rests on TOGETHER, measured on real games by
   scripts/measure-same-game.js and rounded against the bettor: test/model-same-game.js holds it to that. */
import {fairChance, impliedChance, isSameOrBetterPrice, isValidPrice, parlayPrice, toAmerican} from './odds.ts';
import type {AmericanPrice, Game, League, Market, PropStat, SelectionSide} from './types.ts';

export const SAME_GAME_LEGS = 2;

/** a pick at the price it would be taken at; `otherPrice`: the other side's now, when it is newer than the market's copy */
export interface SameGamePick {
  market: Market;
  side: SelectionSide;
  price: AmericanPrice;
  otherPrice?: AmericanPrice;
}
/**
 * `sameGameParlay`: more than two picks, or a game that has started. `sameGameTied`: one result all but decides both.
 * `sameGameUnpriced`: no two-sided price to work from, or too little known of how the two go together.
 */
export type SameGameRefusal = 'sameGameParlay' | 'sameGameTied' | 'sameGameUnpriced';
/** how the two go together: not at all (it pays the two prices multiplied), as far as is known not much, or usually */
export type SameGameLink = 'none' | 'possible' | 'usual';
export type SameGameAnswer = {ok: true; price: AmericanPrice; link: SameGameLink} | {ok: false; code: SameGameRefusal};

/** correlations: with both picks pointing the same way (a player over, his team), and pointing apart */
type Together = readonly [same: number, apart: number];
interface LeagueTogether {
  sideAndTotal: number;
  /** a player's over and his own team, by statistic */
  withSide?: Partial<Record<PropStat, Together>>;
  /** a player's over and the game's */
  withTotal?: Partial<Record<PropStat, Together>>;
  /** two players of one team, or of two; `Pairs`: the ones that differ from the rest */
  teammates?: Together;
  opponents?: Together;
  teammatePairs?: Record<string, Together>;
  opponentPairs?: Record<string, Together>;
}

/** Above every measured range, by a margin. A pair that is worth less together than apart still pays no more than two games
    would: 0. College players are left out: no feed kept the lines they had. */
const TOGETHER: Record<League, LeagueTogether> = {
  nba: {
    sideAndTotal: 0.25,
    withSide: {
      points: [0.3, 0],
      rebounds: [0.25, 0],
      assists: [0.3, 0],
      threes: [0.25, 0],
      pointsReboundsAssists: [0.3, 0],
    },
    withTotal: {
      points: [0.25, 0],
      rebounds: [0, 0.2],
      assists: [0.25, 0],
      threes: [0.25, 0],
      pointsReboundsAssists: [0.25, 0],
    },
    teammates: [0.15, 0.15],
    opponents: [0.1, 0.1],
  },
  nfl: {
    sideAndTotal: 0.2,
    withSide: {
      passingYards: [0.45, 0],
      passingTouchdowns: [0.5, 0],
      rushingYards: [0.5, 0],
      receivingYards: [0.15, 0.25],
      receptions: [0.15, 0.25],
    },
    withTotal: {
      passingYards: [0.65, 0],
      passingTouchdowns: [0.8, 0],
      rushingYards: [0.3, 0],
      receivingYards: [0.3, 0],
      receptions: [0.25, 0],
    },
    teammates: [0.2, 0.2],
    opponents: [0.2, 0.15],
    teammatePairs: {
      'passingYards+receivingYards': [0.6, 0],
      'passingYards+receptions': [0.45, 0],
      'passingYards+rushingYards': [0.15, 0.3],
      'passingTouchdowns+receivingYards': [0.3, 0],
      'passingTouchdowns+receptions': [0.35, 0.1],
      'passingTouchdowns+rushingYards': [0.4, 0.25],
    },
    opponentPairs: {
      'passingTouchdowns+passingTouchdowns': [0.6, 0],
      'passingTouchdowns+passingYards': [0.55, 0],
      'passingYards+passingYards': [0.55, 0.2],
      'passingTouchdowns+receivingYards': [0.3, 0],
      'rushingYards+rushingYards': [0, 0.3],
    },
  },
  mlb: {
    sideAndTotal: 0.35,
    withSide: {strikeouts: [0.35, 0], hits: [0.35, 0], totalBases: [0.35, 0]},
    withTotal: {strikeouts: [0, 0.35], hits: [0.35, 0], totalBases: [0.35, 0]},
    teammates: [0.15, 0.1],
    opponents: [0.2, 0.15],
    opponentPairs: {'hits+strikeouts': [0, 0.25], 'strikeouts+totalBases': [0, 0.25]},
  },
  ncaaf: {sideAndTotal: 0.3},
  ncaab: {sideAndTotal: 0.25},
};

/** A favorite by this much or this likely mostly decides how a game goes: college football's by 28 and more covered with the
    over far more often than any price here allows for. */
const LARGEST_SPREAD = 20.5;
const LARGEST_CHANCE = 0.9;
export const isLopsided = (line: number | null, chance: number): boolean =>
  Math.abs(line ?? 0) > LARGEST_SPREAD || Math.max(chance, 1 - chance) > LARGEST_CHANCE;

const isSide = ({market}: SameGamePick) => market.kind === 'moneyline' || market.kind === 'spread';
const refuse = (code: SameGameRefusal): SameGameAnswer & {ok: false} => ({ok: false, code});

/** how far the two may go together, at most; null when it is not known */
function togetherOf(a: SameGamePick, b: SameGamePick, game: Game): number | null {
  const league = TOGETHER[game.league];
  const [first, second] = [a.market.prop, b.market.prop];
  if (!first && !second) return league.sideAndTotal;
  if (!first || !second) {
    const [player, other] = first ? [a, b] : [b, a];
    const {stat, teamId} = player.market.prop!;
    const pair = (isSide(other) ? league.withSide : league.withTotal)?.[stat];
    if (!pair) return null;
    const isWithHim = isSide(other) ? game[other.side as 'home' | 'away'].id === teamId : other.side === 'over';
    return pair[isWithHim === (player.side === 'over') ? 0 : 1];
  }
  if (!league.withTotal?.[first.stat] || !league.withTotal[second.stat]) return null;
  const areTeammates = first.teamId === second.teamId;
  const pairs = areTeammates ? league.teammatePairs : league.opponentPairs;
  const pair = pairs?.[[first.stat, second.stat].sort().join('+')] ?? league[areTeammates ? 'teammates' : 'opponents'];
  return pair?.[a.side === b.side ? 0 : 1] ?? null;
}

/** the z-score a chance stands for: Abramowitz and Stegun 26.2.23, off by less than 0.0005 */
function zOf(chance: number): number {
  if (chance > 0.5) return -zOf(1 - chance);
  const t = Math.sqrt(-2 * Math.log(chance));
  return (2.515517 + t * (0.802853 + t * 0.010328)) / (1 + t * (1.432788 + t * (0.189269 + t * 0.001308))) - t;
}

/** from this bound on, what was measured is a tendency and not only room for error */
const USUAL = 0.3;
const INTEGRATION_STEPS = 16;
/**
 * The chance that both come in, two results on one bell surface: p1 p2 plus the surface's height at (z1, z2) added up
 * from no correlation to this one (Plackett), by Simpson's rule. The usual two-term shortcut falls short, which would
 * overpay.
 */
export function chanceOfBoth(first: number, second: number, correlation: number): number {
  const [x, y] = [zOf(first), zOf(second)];
  const height = (r: number) =>
    Math.exp((2 * r * x * y - x * x - y * y) / (2 * (1 - r * r))) / (2 * Math.PI * Math.sqrt(1 - r * r));
  let sum = height(0) + height(correlation);
  for (let step = 1; step < INTEGRATION_STEPS; step++)
    sum += (step % 2 ? 4 : 2) * height((correlation * step) / INTEGRATION_STEPS);
  const both = first * second + (sum * correlation) / (3 * INTEGRATION_STEPS);
  return Math.min(first, second, Math.max(0, first + second - 1, both));
}

/** The price of picks that are all on `game`. Never longer than the same prices would pay on two separate games. */
export function priceSameGame(picks: readonly SameGamePick[], game: Game): SameGameAnswer {
  if (picks.length !== SAME_GAME_LEGS || picks.some(({market}) => market.phase === 'live'))
    return refuse('sameGameParlay');
  const [a, b] = picks;
  const isSamePlayer = !!a.market.prop && a.market.prop.playerId === b.market.prop?.playerId;
  if (isSamePlayer || (isSide(a) && isSide(b)) || a.market.id === b.market.id) return refuse('sameGameTied');

  const fair: number[] = [];
  let cut = 1;
  for (const {market, side, price, otherPrice} of picks) {
    const other = otherPrice ?? market.selections.find((selection) => selection.side !== side)?.price;
    const team = market.prop?.teamId;
    const isKnownPlayer = !market.prop || team === game.home.id || team === game.away.id;
    if (!isKnownPlayer || !isValidPrice(price) || !isValidPrice(other)) return refuse('sameGameUnpriced');
    const chance = fairChance(price, other);
    const line = market.selections.find((selection) => selection.side === side)?.line ?? null;
    if (!market.prop && isLopsided(market.kind === 'spread' ? line : null, chance)) return refuse('sameGameUnpriced');
    fair.push(chance);
    cut *= impliedChance(price) / chance;
  }
  const together = togetherOf(a, b, game);
  if (together === null) return refuse('sameGameUnpriced');
  const apart = parlayPrice([a.price, b.price]);
  // longer than any price a bet may have
  if (!isValidPrice(apart)) return refuse('sameGameUnpriced');
  const charged = chanceOfBoth(fair[0], fair[1], together) * cut;
  if (charged >= 1) return refuse('sameGameTied');
  const priced = toAmerican(1 / charged);
  const price = isSameOrBetterPrice(priced, apart) ? apart : priced;
  // no longer than one of its picks alone: the other is as good as decided by it
  if (picks.some((pick) => isSameOrBetterPrice(pick.price, price))) return refuse('sameGameTied');
  // a side and the total hardly do: their bounds are wide only because each game says it once
  const isUsual = together >= USUAL && picks.some(({market}) => market.prop);
  return {ok: true, price, link: together === 0 ? 'none' : isUsual ? 'usual' : 'possible'};
}
