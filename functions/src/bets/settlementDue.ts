/* settlements/{gameId}: the games whose bets are to be graded, and when to look (again). */
import type {WriteBatch} from 'firebase-admin/firestore';
import type {Game, GameState, League} from '../../../src/model/types.ts';
import type {Server} from '../server.ts';

export interface Settlement {
  gameId: string;
  league: League;
  startsAt: number;
  dueAt: number;
  /** how many times it has been graded: later looks are for corrected statistics */
  checks: number;
  /** when the feed last said that the game is not over */
  unfinishedAt?: number;
  /** postponed, canceled, or final after a few innings: since when it has been seen so, look after look, and the last look */
  calledOff?: {state: GameState; since: number; seenAt: number} | null;
}

export const isCalledOff = ({state}: Pick<Game, 'state'>) => state === 'canceled' || state === 'postponed';
export const isOver = (game: Pick<Game, 'state'>) => game.state === 'final' || isCalledOff(game);

/** `isReminder`: nothing new is known about the game, so what was noted about it stays */
export function settlementDue(
  server: Server,
  batch: WriteBatch,
  game: Pick<Game, 'id' | 'league' | 'startsAt'>,
  {isReminder = false} = {},
): void {
  const {id, league, startsAt} = game;
  const due: Settlement = {gameId: id, league, startsAt, dueAt: server.now(), checks: 0};
  batch.set(server.firestore.doc('settlements/' + id), due, {merge: isReminder});
}
