/* The sample games being played: the clock runs, teams score, live lines suspend and come back somewhere else, prices
   drift, and a finished game settles its bets (with the model's grading). */
import type {PlayerLine} from '../../model/settlement.ts';
import type {Game, League, Market} from '../../model/types.ts';
import {labelOf, readClock, stepClock} from './clock.ts';
import type {Clock} from './clock.ts';
import {addToStats, afterScore, newPeriod, playOn, threat} from './play.ts';
import type {Random} from './random.ts';
import {LADDER} from './world.ts';
import type {SampleWorld} from './world.ts';

/** the home team's and the visitor's moneyline, from an even game to a runaway */
const MONEYLINES: [favorite: number, underdog: number][] = [
  [-112, -108],
  [-135, 114],
  [-165, 140],
  [-210, 175],
  [-270, 220],
  [-350, 275],
  [-500, 375],
  [-800, 550],
];
const SCORES: Record<League, {chance: number; points: number[]}> = {
  nfl: {chance: 0.07, points: [3, 7, 7]},
  ncaaf: {chance: 0.08, points: [3, 7, 7]},
  nba: {chance: 0.45, points: [2, 2, 3]},
  ncaab: {chance: 0.4, points: [2, 2, 3]},
  mlb: {chance: 0.06, points: [1, 1, 2]},
};
/** ticks a line stays locked after a score */
const SUSPENDED_TICKS = 2;

export interface Running {
  clocks: Map<string, Clock>;
  /** ticks left locked, by game */
  locked: Map<string, number>;
  /** ticks played, by game */
  played: Map<string, number>;
}
export const newRunning = (): Running => ({clocks: new Map(), locked: new Map(), played: new Map()});

const liveMarketsOf = (world: SampleWorld, gameId: string) =>
  [...world.markets.values()].filter((market) => market.gameId === gameId && market.phase === 'live');

function reprice(market: Market, game: Game, points: number, random: Random, now: number) {
  const lead = (game.homeScore ?? 0) - (game.awayScore ?? 0);
  if (market.kind === 'moneyline') {
    const step = game.league === 'nba' || game.league === 'ncaab' ? 4 : game.league === 'mlb' ? 1 : 3;
    const [favorite, underdog] = MONEYLINES[Math.min(MONEYLINES.length - 1, Math.ceil(Math.abs(lead) / step))];
    for (const selection of market.selections)
      selection.price = (selection.side === 'home') === lead >= 0 ? favorite : underdog;
  } else {
    for (const selection of market.selections) {
      selection.price = random.pick(LADDER);
      if (selection.line === null) continue;
      if (market.kind === 'spread') selection.line = (selection.side === 'home' ? -lead : lead) + 0.5;
      else selection.line += Math.floor(points / 2);
    }
  }
  market.movedAt = now;
}

function drift(market: Market, random: Random, now: number) {
  if (market.kind === 'moneyline' || market.status !== 'open') return;
  for (const selection of market.selections) selection.price = random.pick(LADDER);
  market.movedAt = market.checkedAt = now;
}

/** one step of every live game; returns the games that just ended */
export function playTick(world: SampleWorld, running: Running, random: Random, now: number): Game[] {
  const ended: Game[] = [];
  for (const game of world.games.values()) {
    if (game.state !== 'live') continue;
    const tick = (running.played.get(game.id) ?? 0) + 1;
    running.played.set(game.id, tick);
    const before = running.clocks.get(game.id) ?? readClock(game.league, game.clockLabel);
    const clock = stepClock(game.league, before);
    const markets = liveMarketsOf(world, game.id);
    if (!clock) {
      Object.assign(game, {state: 'final', clockLabel: 'Final'});
      delete game.situation;
      for (const market of world.markets.values()) if (market.gameId === game.id) market.status = 'closed';
      ended.push(game);
      continue;
    }
    running.clocks.set(game.id, clock);
    game.clockLabel = labelOf(game.league, clock);
    if (clock.break) delete game.situation;
    else {
      const isFresh = clock.period !== before.period || !!before.break;
      const fresh = isFresh ? newPeriod(game, random) : undefined;
      if (fresh) game.situation = fresh;
      else playOn(game, random);
      addToStats(world, game.id, random);
    }
    for (const market of markets) market.checkedAt = now;

    const locked = running.locked.get(game.id);
    if (locked !== undefined) {
      if (locked > 1) running.locked.set(game.id, locked - 1);
      else {
        running.locked.delete(game.id);
        for (const market of markets) market.status = 'open';
      }
      continue;
    }
    const {chance, points} = SCORES[game.league];
    const script = world.script?.[game.id];
    const written = script?.find((one) => one.tick === tick);
    if (written || (!script && !clock.break && random.chance(chance))) {
      const scored = written?.points ?? random.pick(points);
      const scorer = written?.side ?? threat(game) ?? (random.chance(0.5) ? 'home' : 'away');
      if (scorer === 'home') game.homeScore = (game.homeScore ?? 0) + scored;
      else game.awayScore = (game.awayScore ?? 0) + scored;
      afterScore(game, scorer, random);
      running.locked.set(game.id, SUSPENDED_TICKS);
      for (const market of markets) {
        reprice(market, game, scored, random, now);
        market.status = 'suspended';
      }
    } else if (random.chance(0.5) && markets.length) drift(random.pick(markets), random, now);
  }
  // now and then a pregame line moves too
  if (random.chance(0.15)) {
    const pregame = [...world.markets.values()].filter(
      (market) => market.phase === 'pregame' && world.games.get(market.gameId)?.state === 'scheduled',
    );
    if (pregame.length) drift(random.pick(pregame), random, now);
  }
  return ended;
}

/** the box score of a game that has just ended: every listed player played, and has the numbers they had */
export function boxScore(world: SampleWorld, gameId: string): Record<string, PlayerLine> {
  const soFar = Object.entries(world.players[gameId] ?? {});
  return Object.fromEntries(soFar.map(([playerId, stats]) => [playerId, {played: true, stats: {...stats}}]));
}
