/* How a leg is doing right now, as a bettor says it. The margin comes from model/standing.ts; a player prop has none
   until the final box score, and says so. */
import {legMarginNow, pointsToGoOver} from '../../../model/standing.ts';
import type {BetLeg, Game} from '../../../model/types.ts';
import {startTime} from './arenaView.ts';

export interface Standing {
  words: string;
  tone: 'ahead' | 'behind' | 'level' | 'none';
}
const RESULTS = {won: 'Won', lost: 'Lost', push: 'Push', void: 'Void'} as const;
const toneOf = (margin: number): Standing['tone'] => (margin > 0 ? 'ahead' : margin < 0 ? 'behind' : 'level');

function liveWords(leg: BetLeg, game: Game, margin: number): string {
  const by = Math.abs(margin);
  if (leg.marketKind === 'moneyline') return margin > 0 ? `Up ${by}` : margin < 0 ? `Down ${by}` : 'Tied';
  if (leg.marketKind === 'spread')
    return margin > 0 ? `Covering by ${by}` : margin < 0 ? `Short by ${by}` : 'On the number';
  if (leg.side === 'under') return margin > 0 ? `${by} to spare` : margin < 0 ? `Past it by ${by}` : 'On the number';
  return margin > 0 ? `Over by ${by}` : `Needs ${pointsToGoOver(leg.line ?? 0, game)} more`;
}

export function standingOf(leg: BetLeg, game: Game | null): Standing {
  if (leg.result !== 'open')
    return {
      words: RESULTS[leg.result],
      tone: leg.result === 'won' ? 'ahead' : leg.result === 'lost' ? 'behind' : 'none',
    };
  if (!game) return {words: '', tone: 'none'};
  if (game.state === 'scheduled') return {words: `Starts ${startTime(game.startsAt)}`, tone: 'none'};
  if (game.state === 'postponed') return {words: 'Game postponed', tone: 'none'};
  if (game.state === 'canceled') return {words: 'Game canceled', tone: 'none'};
  if (leg.marketKind === 'playerProp') return {words: 'Settles on the box score', tone: 'none'};
  const margin = legMarginNow(leg, game);
  if (margin === null) return {words: 'Waiting on the score', tone: 'none'};
  return {words: liveWords(leg, game, margin), tone: toneOf(margin)};
}
