/* An NBA game's team fouls, bonus and timeouts: ESPN keeps them apart from the scoreboard. Read after the prices and the
   holds, and shown with the next round's score: a price never waits for them. */
import type {Game, GameSituation} from '../../../src/model/types.ts';
import {SECOND, type Server} from '../server.ts';

export type BonusMemory = Map<string, {situation: GameSituation | null; readAt: number}>;
const READ_EVERY = 15 * SECOND;
/** the answer is about a possession or two; after this it is about another game */
const LASTS = 45 * SECOND;

const isPlaying = ({league, state, clockLabel}: Game) =>
  league === 'nba' && state === 'live' && clockLabel !== 'Halftime' && !clockLabel.startsWith('End');

export async function followBonus(server: Server, games: readonly Game[], memory: BonusMemory): Promise<void> {
  await Promise.all(
    games.filter(isPlaying).map(async (game) => {
      const readAt = server.now();
      if (readAt - (memory.get(game.id)?.readAt ?? 0) < READ_EVERY) return;
      try {
        memory.set(game.id, {situation: await server.feeds.situation(game), readAt});
      } catch (error) {
        console.error(`Reading the situation of game ${game.id} failed`, error);
      }
    }),
  );
}

export function withBonus(game: Game, memory: BonusMemory, now: number): Game {
  const known = memory.get(game.id);
  if (!known?.situation || !isPlaying(game) || now - known.readAt > LASTS) return game;
  return {...game, situation: known.situation};
}
