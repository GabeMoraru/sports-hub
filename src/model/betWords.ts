/* What a pick needs, in one line a newcomer can follow: "Eagles must win by 5 or more." The same rules as settlement.ts,
   said before the game instead of after it (reasons.ts). A whole-number line can push, so it says when. */
import {firstOver, lastUnder, scoringUnit, statNoun} from './labels.ts';
import type {SameGameLink} from './sameGame.ts';
import type {BetLeg, League, PropStat} from './types.ts';

export type WordedPick = Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop' | 'league' | 'label'>;

/** the leagues whose games can end level; in the others someone always wins */
const LEAGUES_WITH_TIES: readonly League[] = ['nfl'];

const pushOn = (line: number, words: string) => (Number.isInteger(line) ? ` ${words} is a push.` : '');
/** "2 or fewer", or just "1" */
const upTo = (most: number) => (most === 1 ? '1' : `${most} or fewer`);

/** a label is the team, then the line: "Trail Blazers -3.5", "Chiefs to win" */
export const teamInLabel = ({marketKind, label}: Pick<BetLeg, 'marketKind' | 'label'>) =>
  marketKind === 'spread' ? label.slice(0, label.lastIndexOf(' ')) : label.replace(/ to win$/, '');

function winnerWords({marketKind, league, label, ...pick}: WordedPick): string {
  const team = teamInLabel({marketKind, label});
  const line = marketKind === 'spread' ? (pick.line ?? 0) : 0;
  if (line === 0) return `${team} must win.${LEAGUES_WITH_TIES.includes(league) ? ' A tie is a push.' : ''}`;
  if (line < 0) {
    const needed = firstOver(-line);
    const margin = needed === 1 ? '' : ` by ${needed} or more`;
    return `${team} must win${margin}.${pushOn(line, `Winning by exactly ${-line}`)}`;
  }
  const most = lastUnder(line);
  const orLose = most > 0 ? `, or lose by ${upTo(most)}` : ' or tie';
  return `${team} must win${orLose}.${pushOn(line, `Losing by exactly ${line}`)}`;
}

function totalWords({side, line, league}: WordedPick): string {
  const total = line ?? 0;
  const goal = side === 'over' ? `${firstOver(total)} or more` : `${lastUnder(total)} or fewer`;
  return `Both teams together: ${goal} ${scoringUnit({league})}s.${pushOn(total, `Exactly ${total}`)}`;
}

/** the board's "Pts + Reb + Ast" in full */
const nounOf = (stat: PropStat, value: number) =>
  stat === 'pointsReboundsAssists' ? 'points, rebounds and assists' : statNoun(stat, value);

function propWords({side, line, prop}: WordedPick): string {
  if (!prop) throw new Error('A player prop needs its player');
  const {playerName, stat} = prop;
  if (stat === 'anytimeTouchdown') return `${playerName} must score a touchdown.`;
  if (line === null) return stat === 'homeRuns' ? `${playerName} must hit a home run.` : `${playerName} must score.`;
  if (side === 'under') {
    const most = lastUnder(line);
    const goal = most > 0 ? `${most} ${nounOf(stat, most)} or fewer` : `no ${nounOf(stat, 0)}`;
    return `${playerName} must finish with ${goal}.${pushOn(line, `Exactly ${line}`)}`;
  }
  // "2+" is reached by 2: it can't push
  const isAtLeast = side === 'yes';
  const goal = isAtLeast ? Math.ceil(line) : firstOver(line);
  const push = isAtLeast ? '' : pushOn(line, `Exactly ${line}`);
  return `${playerName} needs at least ${goal} ${nounOf(stat, goal)}.${push}`;
}

export function pickInWords(pick: WordedPick): string {
  if (pick.marketKind === 'playerProp') return propWords(pick);
  return pick.marketKind === 'total' ? totalWords(pick) : winnerWords(pick);
}

export const parlayInWords = (picks: number) =>
  `${picks === 2 ? 'Both picks' : `All ${picks} picks`} must win. A push drops off and the rest decide.`;

/** a group parlay on the slip: placing it shares it */
export const groupInWords = (picks: number) =>
  `All ${picks} must win. Everyone sees it now, but your stake only once betting closes.`;

/** a same game parlay on the slip, and why it does not pay the two prices multiplied */
export const sameGameInWords = (link: SameGameLink) =>
  ({
    none: parlayInWords(2),
    possible: 'Both must win. If one does, the other is a bit likelier, so it pays a little less.',
    usual: 'Both must win. If one does, the other usually does too, so it pays less.',
  })[link];

/** a whole ticket: its one pick, or how a parlay wins */
export function betInWords(legs: readonly WordedPick[]): string {
  if (legs.length === 1) return pickInWords(legs[0]);
  return parlayInWords(legs.length);
}
