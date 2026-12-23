/* boards/{league}: today's games and their pregame lines, one document per league, looked at every minute. A run reads a
   league only when something could have changed, and writes only what did: mostly to boardChanges/{league}
   (src/model/board.ts), for every phone downloads a document whole each time it is written. */
import {isDeepStrictEqual} from 'node:util';
import {withChanges, type BoardChanges} from '../../../src/model/board.ts';
import {LEAGUES, type Game, type League, type Market} from '../../../src/model/types.ts';
import {carryOver} from '../feeds/index.ts';
import {DAY, HOUR, MINUTE, SECOND, runAll, type Server, type StoredBoard} from '../server.ts';
import {isOver, settlementDue} from '../bets/settlementDue.ts';
import {changedFields} from '../live/poll.ts';

/** ESPN answers odds one game at a time: how many of a league's games one run may ask for */
const ODDS_READS_PER_RUN = 12;

/** changes larger than this share of their document go into it: whoever opens the app downloads both */
const LARGEST_CHANGES = 0.25;

interface KnownBoard {
  /** the document as it was written */
  stored: StoredBoard;
  /** the same with its changes: how the league stands */
  board: StoredBoard;
  /** the changes as they were sent, by their path under boardChanges/{league} */
  sent: Record<string, unknown>;
}

/** what the one warm instance remembers between runs, so an unchanged board costs no Firestore read */
export interface BoardMemory {
  boards: Map<League, KnownBoard>;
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
export const withoutSituation = ({situation: _situation, ...game}: Game): Game => game;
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

const withoutTime = (market: Market | undefined) => ({...market, checkedAt: 0});
const withoutTimes = ({games, markets}: StoredBoard) => ({games, markets: markets.map(withoutTime)});

/** What sets `board` apart from the stored document, by path. Null when the document has to be written again: other games
    are on it, a field went away (a null cannot be sent), or the changes have grown too large. */
function changesSince(stored: StoredBoard, board: StoredBoard): Record<string, unknown> | null {
  const isSameList = stored.games.map(({id}) => id).join() === board.games.map(({id}) => id).join();
  if (!stored.writtenAt || !isSameList) return null;
  const changes: Record<string, unknown> = Object.assign(
    {},
    ...board.games.map((game, index) => changedFields('games/' + game.id, stored.games[index], game)),
  );
  if (Object.values(changes).includes(null)) return null;
  const marketsNow = new Map(board.markets.map((market) => [market.id, market]));
  for (const old of stored.markets)
    if (!marketsNow.has(old.id)) changes['markets/' + old.id] = {...old, status: 'closed'};
  const marketsThen = new Map(stored.markets.map((market) => [market.id, market]));
  for (const market of board.markets)
    if (!isDeepStrictEqual(withoutTime(market), withoutTime(marketsThen.get(market.id))))
      changes['markets/' + market.id] = market;
  return JSON.stringify(changes).length > JSON.stringify(stored).length * LARGEST_CHANGES ? null : changes;
}

/** as it stands, its changes included: after a cold start, and for today's card; null: there is no board yet */
export async function readBoard(server: Server, league: League): Promise<KnownBoard | null> {
  const stored = (await server.firestore.doc('boards/' + league).get()).data() as StoredBoard | undefined;
  if (!stored) return null;
  const changes = (await server.realtime.ref('boardChanges/' + league).get()).val() as BoardChanges | null;
  const board = withChanges(stored, changes);
  return {stored, board, sent: changesSince(stored, board) ?? {}};
}

/** only what differs from what was sent before; null takes one back */
async function sendChanges(server: Server, board: StoredBoard, before: KnownBoard, changes: Record<string, unknown>) {
  const update: Record<string, unknown> = {checkedAt: board.checkedAt};
  for (const path of Object.keys(before.sent)) if (!(path in changes)) update[path] = null;
  for (const [path, value] of Object.entries(changes))
    if (!isDeepStrictEqual(value, before.sent[path])) update[path] = value;
  await server.realtime.ref('boardChanges/' + board.league).update(update);
}

export async function refreshBoard(server: Server, league: League, memory: BoardMemory): Promise<void> {
  const now = server.now();
  const reference = server.firestore.doc('boards/' + league);
  const known = memory.boards.get(league) ?? (await readBoard(server, league));
  const before: StoredBoard = known?.board ?? {league, games: [], markets: [], checkedAt: 0};

  // runs start a few seconds early or late: a minute is still a minute
  const isScoreboardDue = !known || now - before.checkedAt >= scoreboardInterval(before.games, now) - 10 * SECOND;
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
  if (known && isDeepStrictEqual(withoutTimes(board), withoutTimes(before))) {
    memory.boards.set(league, {...known, board});
    return;
  }

  // the games the live poller may be asked to read (poll.ts), before anyone sees them as live
  const playing = (some: readonly Game[]) => some.filter(({state}) => state === 'live').map(({id}) => id);
  if (!known || playing(games).join() !== playing(before.games).join())
    await server.realtime.ref('playing/' + league).set(Object.fromEntries(playing(games).map((id) => [id, true])));

  const changesReference = server.realtime.ref('boardChanges/' + league);
  // A run cut off between the two databases, or another instance, may have left changes of another document there:
  // phones would leave ours alone, so the document is written again.
  const isInStep = known && (await changesReference.child('since').get()).val() === known.stored.writtenAt;
  const changes = isInStep ? changesSince(known.stored, board) : null;
  const batch = server.firestore.batch();
  if (!changes) batch.set(reference, {...board, writtenAt: now});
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
  if (known && changes) await sendChanges(server, board, known, changes);
  else await changesReference.set({since: now, checkedAt: board.checkedAt});
  // remembered only once stored: a failed write is found again by the next run
  const stored = known && changes ? known.stored : {...board, writtenAt: now};
  memory.boards.set(league, {stored, board, sent: changes ?? {}});
}

export async function refreshBoards(server: Server, memory: BoardMemory): Promise<void> {
  await runAll(
    'Refreshing a board',
    LEAGUES.map((league) => refreshBoard(server, league, memory)),
  );
}
