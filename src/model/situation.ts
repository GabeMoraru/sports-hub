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
