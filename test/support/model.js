// Made-up games, markets and slips for the rules' tests (test/model*.js) and scripts/simulate-season.js.
import {decideBet} from '../../src/model/betting.ts';
import {createWeek} from '../../src/model/week.ts';

/** the same numbers every run: mulberry32 */
export function createRandom(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (from, to) => from + Math.floor(next() * (to - from + 1));
  return {next, whole, pick: (list) => list[whole(0, list.length - 1)], chance: (share) => next() < share};
}

export const HOUR = 3_600_000;
/** Wednesday, October 21, 2026, noon in New York */
export const NOW = Date.UTC(2026, 9, 21, 16);
const team = (abbreviation, name) => ({
  id: abbreviation,
  abbreviation,
  name,
  color: '#112233',
  alternateColor: '#ffffff',
  logoUrl: '',
});
export const makeGame = (id, more = {}) => ({
  id,
  league: 'nfl',
  startsAt: NOW + 24 * HOUR,
  state: 'scheduled',
  home: team('KC', 'Chiefs'),
  away: team('NE', 'Patriots'),
  homeScore: null,
  awayScore: null,
  clockLabel: '',
  ...more,
});
export const WEEK = createWeek({seasonId: 's1', number: 1, stage: 'regular', boostedGameId: null}, NOW, []);

const PLAYER = {playerId: 'p1', playerName: 'Sam Carter', teamId: 'KC'};
/** sides as {home: price} or {over: price, under: price}; `line` from the home side's (or the number's) point of view */
export function makeMarket(gameId, kind, line, prices, {phase = 'pregame', stat, status = 'open', at = NOW} = {}) {
  const name = kind === 'playerProp' ? `playerProp:p1:${stat}:${line}` : kind;
  const id = `${gameId}:${name}${phase === 'live' ? ':live' : ''}`;
  const lineOf = (side) => (line === null ? null : kind === 'spread' && side === 'away' ? -line : line);
  const selections = Object.entries(prices).map(([side, price]) => ({
    id: `${id}:${side}`,
    side,
    line: lineOf(side),
    price,
  }));
  const prop = stat ? {...PLAYER, stat} : null;
  return {id, gameId, kind, phase, status, selections, prop, checkedAt: at, movedAt: at};
}

let requests = 0;
/** a slip on [market, side] pairs, seen at the current terms */
export function makeSlip(picks, more = {}) {
  return {
    requestId: `request-${++requests}`,
    legs: picks.map(([market, side]) => {
      const selection = market.selections.find((candidate) => candidate.side === side);
      return {marketId: market.id, side, seenLine: selection?.line ?? null, seenPrice: selection?.price ?? -110};
    }),
    stake: 100,
    useBoost: false,
    isAllIn: false,
    isShared: false,
    ...more,
  };
}
export const makeContext = (more = {}) => ({
  memberId: 'ana',
  week: WEEK,
  now: NOW,
  markets: [],
  games: [],
  weekBets: [],
  bankroll: 1000,
  ...more,
});
/** a bet that must be accepted */
export function mustBet(slip, context) {
  const decision = decideBet(slip, context);
  if (!decision.ok) throw new Error(`Refused: ${decision.code}`);
  return decision.bet;
}
export const makeFacts = (id, homeScore, awayScore, more = {}) => ({
  id,
  league: 'nfl',
  state: 'final',
  homeScore,
  awayScore,
  players: null,
  ...more,
});
