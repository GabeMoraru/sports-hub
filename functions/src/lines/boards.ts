/* boards/{league}: today's games and their pregame lines, one small document per league, looked at every minute. A run
   reads a league only when something could have changed, and writes only what did. */
import {LEAGUES, type Game, type League, type Market} from '../../../src/model/types.ts';
import {carryOver} from '../feeds/index.ts';
import {DAY, HOUR, MINUTE, SECOND, runAll, type Server, type StoredBoard} from '../server.ts';
import {isOver, settlementDue} from '../bets/settlementDue.ts';

/** ESPN answers odds one game at a time: how many of a league's games one run may ask for */
const ODDS_READS_PER_RUN = 12;

/** what the one warm instance remembers between runs, so an unchanged board costs no Firestore read */
export interface BoardMemory {
  boards: Map<League, StoredBoard>;
  /** by game: when its odds were last asked for, posted or not */
  oddsReadAt: Map<string, number>;
}
export const createBoardMemory = (): BoardMemory => ({boards: new Map(), oddsReadAt: new Map()});

/** how old a league's scoreboard may get */
export function scoreboardInterval(games: readonly Game[], now: number): number {
  const isPlaying = games.some(
    ({state, startsAt}) => state === 'live' || (state === 'scheduled' && startsAt - now < 15 * MINUTE),
  );
  if (isPlaying) return MINUTE;
  return games.some(({state, startsAt}) => state === 'scheduled' && startsAt - now < DAY) ? 5 * MINUTE : 30 * MINUTE;
}

/** how old a game's pregame lines may get: a bet reads the price again anyway */
export function oddsInterval(game: Game, now: number): number {
  const untilStart = game.startsAt - now;
  if (untilStart < HOUR) return 2 * MINUTE;
  if (untilStart < 6 * HOUR) return 10 * MINUTE;
  return untilStart < 36 * HOUR ? 30 * MINUTE : 2 * HOUR;
}

/** Down and distance change with every play: they are live/'s. On a board each would be a write that every phone reads. */
const withoutSituation = ({situation: _situation, ...game}: Game): Game => game;
const isWorthShowing = (game: Game, now: number) =>
  isOver(game) ? game.startsAt > now - DAY : game.startsAt < now + 8 * DAY;

/** games/{gameId} follows these; the running score and clock are on the board and in live/ */
const changesGameDocument = (before: Game | undefined, game: Game) =>
  !before ||
  before.state !== game.state ||
  before.startsAt !== game.startsAt ||
  (game.state === 'final' &&
    (before.homeScore !== game.homeScore ||
      before.awayScore !== game.awayScore ||
      before.isShortened !== game.isShortened));

async function readDueOdds(server: Server, games: readonly Game[], memory: BoardMemory, markets: readonly Market[]) {
  const now = server.now();
  const lastReadAt = ({id}: Game) =>
    memory.oddsReadAt.get(id) ?? markets.find(({gameId}) => gameId === id)?.checkedAt ?? 0;
  const lateness = (game: Game) => now - lastReadAt(game) - oddsInterval(game, now);
  const due = games
    .filter((game) => game.state === 'scheduled' && game.startsAt > now && lateness(game) >= 0)
    .sort((a, b) => a.startsAt - b.startsAt || lateness(b) - lateness(a))
    .slice(0, ODDS_READS_PER_RUN);
  const read = new Map<string, Market[]>();
  await runAll(
    'Reading odds',
    due.map(async ({id, league}) => {
      memory.oddsReadAt.set(id, now);
      const fresh = await server.feeds.gameOdds(league, id);
      read.set(
        id,
        fresh.filter(({phase}) => phase === 'pregame'),
      );
    }),
  );
  return read;
}

const withoutTimes = ({games, markets}: StoredBoard) =>
  JSON.stringify({games, markets: markets.map((market) => ({...market, checkedAt: 0}))});

export async function refreshBoard(server: Server, league: League, memory: BoardMemory): Promise<void> {
  const now = server.now();
  const reference = server.firestore.doc('boards/' + league);
  const stored = memory.boards.get(league) ?? ((await reference.get()).data() as StoredBoard | undefined);
  const before: StoredBoard = stored ?? {league, games: [], markets: [], checkedAt: 0};

  // runs start a few seconds early or late: a minute is still a minute
  const isScoreboardDue = !stored || now - before.checkedAt >= scoreboardInterval(before.games, now) - 10 * SECOND;
  const games = isScoreboardDue
    ? (await server.feeds.scoreboard(league)).filter((game) => isWorthShowing(game, now)).map(withoutSituation)
    : before.games;
  const read = await readDueOdds(server, games, memory, before.markets);
  const markets = games
    .filter(({state, startsAt}) => state === 'scheduled' && startsAt > now)
    .flatMap(({id}) => {
      const previous = before.markets.filter(({gameId}) => gameId === id);
      const fresh = read.get(id);
      return fresh
        ? fresh.map((market) =>
            carryOver(
              previous.find((old) => old.id === market.id),
              market,
            ),
          )
        : previous;
    });
  const board: StoredBoard = {league, games, markets, checkedAt: isScoreboardDue ? now : before.checkedAt};
  if (stored && withoutTimes(board) === withoutTimes(before)) {
    memory.boards.set(league, board);
    return;
  }

  // the games the live poller may be asked to read (poll.ts), before anyone sees them as live
  const playing = (some: readonly Game[]) => some.filter(({state}) => state === 'live').map(({id}) => id);
  if (!stored || playing(games).join() !== playing(before.games).join())
    await server.realtime.ref('playing/' + league).set(Object.fromEntries(playing(games).map((id) => [id, true])));

  const batch = server.firestore.batch().set(reference, board);
  const gamesBefore = new Map(before.games.map((game) => [game.id, game]));
  for (const game of games) {
    const previous = gamesBefore.get(game.id);
    if (!changesGameDocument(previous, game)) continue;
    batch.set(server.firestore.doc('games/' + game.id), game);
    // pregame props are over with the start
    if (previous?.state === 'scheduled' && game.state !== 'scheduled')
      batch.delete(server.firestore.doc('props/' + game.id));
    if (isOver(game)) settlementDue(server, batch, game);
  }
  await batch.commit();
  // remembered only once stored: a failed write is found again by the next run
  memory.boards.set(league, board);
}

export async function refreshBoards(server: Server, memory: BoardMemory): Promise<void> {
  await runAll(
    'Refreshing a board',
    LEAGUES.map((league) => refreshBoard(server, league, memory)),
  );
}
