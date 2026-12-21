/* How a bet is doing while its game is still on: what it would grade as if the game ended on the present score. */
import {legMargin} from './settlement.ts';
import type {BetLeg, Game} from './types.ts';

/**
 * How far a leg is ahead (positive) or behind (negative) at the present score; 0 is on the number. Null when the score
 * can't tell: a game that isn't being played or over, and any player prop, whose statistics only come with the final.
 */
export function legMarginNow(
  leg: Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop'>,
  game: Pick<Game, 'id' | 'league' | 'state' | 'homeScore' | 'awayScore'>,
): number | null {
  if (game.state !== 'live' && game.state !== 'final') return null;
  return legMargin(leg, {...game, state: 'final', players: null});
}

/** the points a total still needs before the over wins; 0 once it has */
export function pointsToGoOver(line: number, game: Pick<Game, 'homeScore' | 'awayScore'>): number {
  const scored = (game.homeScore ?? 0) + (game.awayScore ?? 0);
  return Math.max(0, Math.floor(line) + 1 - scored);
}
