/* settlements/{gameId}: the games whose bets are to be graded, and when to look (again). */
import type {WriteBatch} from 'firebase-admin/firestore';
import type {Game, League} from '../../../src/model/types.ts';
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
}

export const isOver = ({state}: Pick<Game, 'state'>) =>
  state === 'final' || state === 'canceled' || state === 'postponed';

export function settlementDue(server: Server, batch: WriteBatch, game: Pick<Game, 'id' | 'league' | 'startsAt'>): void {
  const {id, league, startsAt} = game;
  const due: Settlement = {gameId: id, league, startsAt, dueAt: server.now(), checks: 0};
  batch.set(server.firestore.doc('settlements/' + id), due);
}
