/* A league's board as it stands: the stored document, and what has changed since it was written. A document is sent whole
   to every phone at each write (a college one is 200 KB), so the scores and prices of the minute travel by themselves
   (docs/architecture.md, "Boards"). */
import type {Game, League, Market} from './types.ts';

export interface BoardNow {
  league: League;
  games: Game[];
  markets: Market[];
  /** when the server last read the league */
  checkedAt?: number;
  /** when the document was written: its changes name it. Boards from before there were any have none. */
  writtenAt?: number;
}
/** boardChanges/{league} in the Realtime Database */
export interface BoardChanges {
  /** `writtenAt` of the document they belong to */
  since: number;
  checkedAt: number;
  /** by game, only the fields that differ */
  games?: Record<string, Partial<Game>>;
  /** by market, whole; `closed`: gone from the board */
  markets?: Record<string, Market>;
}

/** the Realtime Database drops nulls and may key a list: a market as it was before it went there */
export const wholeMarket = (market: Market): Market => ({
  ...market,
  selections: Object.values(market.selections ?? {}).map((one) => ({...one, line: one.line ?? null})),
  prop: market.prop ?? null,
});

export const isChangeOf = (board: BoardNow, changes: BoardChanges | null): changes is BoardChanges =>
  board.writtenAt !== undefined && changes?.since === board.writtenAt;

/** the board itself when the changes belong to another copy of it */
export function withChanges<Board extends BoardNow>(board: Board, changes: BoardChanges | null): Board {
  if (!isChangeOf(board, changes)) return board;
  const markets = new Map(board.markets.map((market) => [market.id, market]));
  for (const market of Object.values(changes.markets ?? {})) markets.set(market.id, wholeMarket(market));
  return {
    ...board,
    games: board.games.map((game) => ({...game, ...changes.games?.[game.id]})),
    markets: [...markets.values()].filter(({status}) => status !== 'closed'),
    checkedAt: changes.checkedAt,
  };
}
