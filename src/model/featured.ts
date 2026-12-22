/* Which games the odds board features: the ones hardest to call, going by the moneyline. It alone compares across
   sports: a 3-point spread is close in the NFL and a coin flip in the NBA. */
import {fairChance} from './odds.ts';
import type {Game, Market} from './types.ts';

export const MOST_CLOSEST_GAMES = 5;
export const CLOSEST_GAMES_WITHIN_DAYS = 2;
/** a favorite with a better chance than this is not in a close game */
const CLOSE_FAVORITE_CHANCE = 0.6;
const DAY_MS = 24 * 60 * 60 * 1000;

/** the closest games not yet started, in the order they start: a price that drifts rarely moves a row under a thumb */
export function closestGames(games: readonly Game[], markets: readonly Market[], now: number): Game[] {
  const favoriteChances = new Map<string, number>();
  for (const {gameId, kind, phase, status, selections} of markets) {
    if (kind !== 'moneyline' || phase !== 'pregame' || status === 'closed' || selections.length !== 2) continue;
    const chance = fairChance(selections[0].price, selections[1].price);
    favoriteChances.set(gameId, Math.max(chance, 1 - chance));
  }
  const favoriteChanceOf = ({id}: Game) => favoriteChances.get(id) ?? 1;
  return games
    .filter(
      (game) =>
        game.state === 'scheduled' &&
        game.startsAt > now &&
        game.startsAt < now + CLOSEST_GAMES_WITHIN_DAYS * DAY_MS &&
        favoriteChanceOf(game) <= CLOSE_FAVORITE_CHANCE,
    )
    .sort((a, b) => favoriteChanceOf(a) - favoriteChanceOf(b))
    .slice(0, MOST_CLOSEST_GAMES)
    .sort((a, b) => a.startsAt - b.startsAt);
}
