/* Reading a live game's situation the way a fan does: the down, the spot, who is in scoring position. */
import type {BaseballSituation, FootballSituation, Game} from './types.ts';

const DOWNS = ['1st', '2nd', '3rd', '4th'];
const RED_ZONE_YARDS = 20;

export const yardsToGoal = ({possession, yardLine}: FootballSituation) =>
  possession === 'home' ? 100 - yardLine : yardLine;
export const isInRedZone = (situation: FootballSituation) => yardsToGoal(situation) <= RED_ZONE_YARDS;
/** where the first down is, in yards from the home team's goal line; the goal line itself when that is closer */
export function lineToGain(situation: FootballSituation): number {
  const yards = Math.min(situation.distance, yardsToGoal(situation));
  return situation.yardLine + (situation.possession === 'home' ? yards : -yards);
}
/** "2nd & 7", "1st & Goal" */
export function downWords(situation: FootballSituation): string {
  const toGo = situation.distance >= yardsToGoal(situation) ? 'Goal' : situation.distance;
  return `${DOWNS[situation.down - 1]} & ${toGo}`;
}
/** "KC 34": the team whose half the ball is in; "50" at midfield */
export function spotWords({yardLine}: FootballSituation, {home, away}: Pick<Game, 'home' | 'away'>): string {
  if (yardLine === 50) return '50';
  return yardLine < 50 ? `${home.abbreviation} ${yardLine}` : `${away.abbreviation} ${100 - yardLine}`;
}

export const isInScoringPosition = ({onSecond, onThird}: BaseballSituation) => onSecond || onThird;

const occupied = ({onFirst, onSecond, onThird}: BaseballSituation) =>
  [onThird && 3, onSecond && 2, onFirst && 1].filter((base) => base !== false);
/** Who went where between two looks at the same half inning: from a base (0: the batter) to a base, 4 for home, or null
    for a runner who is out. Nobody passes the runner ahead, and one who can have stayed has. */
export function runnersBetween(before: BaseballSituation, after: BaseballSituation, runs: number) {
  const moves: {from: number; to: number | null}[] = [];
  const runners = occupied(before);
  for (const base of occupied(after)) {
    // whoever was already past this base has left it
    while (runners.length && runners[0] > base) moves.push({from: runners.shift()!, to: null});
    moves.push({from: runners.shift() ?? 0, to: base});
  }
  moves.push(...runners.map((from) => ({from, to: null})));
  // the runners in front are the ones who scored
  let home = runs;
  return moves
    .sort((a, b) => b.from - a.from)
    .map((move) => (move.to === null && home-- > 0 ? {from: move.from, to: 4} : move));
}
