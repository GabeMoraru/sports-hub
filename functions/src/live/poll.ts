/* The one live poller. A run every minute leaves at once when nobody is watching and no live bet is out; otherwise it
   reads every such game about every 10 seconds, writes what changed to the Realtime Database, ends the holds that are
   over and follows an NBA game's fouls (bonus.ts) and the players bet on (propProgress.ts), until the next run takes over. */
import {isDeepStrictEqual} from 'node:util';
import {wholeMarket} from '../../../src/model/board.ts';
import type {Game, League, Market} from '../../../src/model/types.ts';
import {isCalledOff, isOver, settlementDue} from '../bets/settlementDue.ts';
import {carryOver} from '../feeds/index.ts';
import {DAY, isGameId, readAll, readGames, runAll, SECOND, type Server, type StoredBet} from '../server.ts';
import {followBonus, withBonus, type BonusMemory} from './bonus.ts';
import {finishSending} from '../push/sender.ts';
import {endHolds} from './holds.ts';
import {holdLease, releaseLease} from './lease.ts';
import {createPropMemory, followProps, type PropMemory} from './propProgress.ts';

const ROUND = 10 * SECOND;
/** a run stops here, so that the next minute's finds the lease free */
const RUN = 56 * SECOND;
/** how long a run waits for the one before it to finish */
const TAKEOVER = 12 * SECOND;
/** a game read again within this has been followed all along */
const LONGEST_GAP = 30 * SECOND;

/** live/{gameId} */
export interface LiveNode {
  gameId: string;
  game: Game;
  markets: Market[];
  checkedAt: number;
  /** read without a long gap since then: a move found by the first read may have happened any time before it */
  followedSince: number;
}
/** the Realtime Database drops nulls and empty lists */
type StoredLiveNode = Partial<LiveNode> | null;

/** Once an hour: live/ holds a game from its first watcher on. A day after it was last read its bets are graded (their
    numbers stay with them) and the week's last hours are over. Asks only for the old ones (`.indexOn` in the rules). */
export async function forgetOldLiveGames(server: Server): Promise<void> {
  const old = server.realtime
    .ref('live')
    .orderByChild('checkedAt')
    .endAt(server.now() - DAY)
    .limitToFirst(100);
  const gameIds = Object.keys(((await old.get()).val() as Record<string, unknown> | null) ?? {});
  if (gameIds.length) await server.realtime.ref('live').update(Object.fromEntries(gameIds.map((id) => [id, null])));
}

const liveBets = (server: Server) => server.firestore.collection('bets');
const waitingBets = (server: Server) =>
  readAll<StoredBet>(liveBets(server).where('status', 'in', ['pending', 'oddsChanged']));

/** Which games are watched, and by whom. Asked game by game, and only of games being played: a phone may write any number of made-up ones under watching/. */
async function readWatched(server: Server): Promise<{watched: string[]; present: Set<string>}> {
  const playing = (await server.realtime.ref('playing').get()).val() as Record<string, Record<string, true>> | null;
  const gameIds = Object.values(playing ?? {})
    .flatMap((games) => Object.keys(games))
    .filter(isGameId);
  const watchers = await Promise.all(
    gameIds.map(async (id) => Object.keys((await server.realtime.ref('watching/' + id).get()).val() ?? {})),
  );
  return {watched: gameIds.filter((_, index) => watchers[index].length), present: new Set(watchers.flat())};
}

export interface PollMemory {
  /** what this run knows of live/{gameId} */
  nodes: Map<string, LiveNode>;
  /** games asked for that are not being played */
  idle: Set<string>;
  props: PropMemory;
  bonus: BonusMemory;
}

/** the games to read: of those asked for, the ones being played */
async function findLiveGames(server: Server, gameIds: ReadonlySet<string>, memory: PollMemory): Promise<Game[]> {
  const unknown = [...gameIds].filter((id) => !memory.nodes.has(id) && !memory.idle.has(id)).slice(0, 100);
  for (const game of await readGames(server, unknown)) {
    if (game.state !== 'live') continue;
    const stored = (await server.realtime.ref('live/' + game.id).get()).val() as StoredLiveNode;
    const markets = Object.values(stored?.markets ?? {}).map(wholeMarket);
    const isFollowed = server.now() - (stored?.checkedAt ?? 0) <= LONGEST_GAP;
    const followedSince = isFollowed ? (stored?.followedSince ?? 0) : 0;
    memory.nodes.set(game.id, {gameId: game.id, game, markets, checkedAt: 0, followedSince});
  }
  for (const id of unknown) if (!memory.nodes.has(id)) memory.idle.add(id);
  return [...gameIds].flatMap((id) => memory.nodes.get(id)?.game ?? []);
}

/** A market opened again after a lock has been looked at by the sportsbook: that counts as a move, even to the same price. */
function followMarket(previous: Market | undefined, fresh: Market): Market {
  const market = carryOver(previous, fresh);
  return previous?.status === 'suspended' && market.status === 'open' ? {...market, movedAt: market.checkedAt} : market;
}

/** What changed of a game, field by field: a clock is a few bytes, the whole game half a kilobyte. Null takes one away. */
export function changedFields(path: string, before: Game, now: Game): Record<string, unknown> {
  const fields = [...new Set([...Object.keys(before), ...Object.keys(now)])] as (keyof Game)[];
  return Object.fromEntries(
    fields
      // never by their text: a database gives the fields back in an order of its own
      .filter((field) => !isDeepStrictEqual(before[field], now[field]))
      .map((field) => [`${path}/${field}`, now[field] ?? null]),
  );
}

const withoutTime = (market: Market) => JSON.stringify({...market, checkedAt: 0});

async function readGame(
  server: Server,
  game: Game,
  scoreboard: Promise<Game[]>,
  memory: PollMemory,
): Promise<LiveNode> {
  const before = memory.nodes.get(game.id) as LiveNode;
  const [games, odds] = await Promise.all([scoreboard, server.feeds.gameOdds(game.league, game.id)]);
  const current = withBonus(games.find(({id}) => id === game.id) ?? game, memory.bonus, server.now());
  const isPlaying = current.state === 'live';
  const fresh = odds.filter(({phase}) => phase === 'live');
  const markets = fresh.map((market) =>
    followMarket(
      before.markets.find(({id}) => id === market.id),
      market,
    ),
  );
  // a market the source no longer lists is locked while the game goes on
  for (const old of before.markets)
    if (!markets.some(({id}) => id === old.id)) markets.push({...old, status: 'suspended', checkedAt: server.now()});
  // a game called off may be back on
  const stopped = isCalledOff(current) ? 'suspended' : 'closed';
  const readAt = server.now();
  const isGap = before.checkedAt > 0 && readAt - before.checkedAt > LONGEST_GAP;
  const node: LiveNode = {
    gameId: game.id,
    game: current,
    markets: isPlaying ? markets : markets.map((market): Market => ({...market, status: stopped})),
    checkedAt: readAt,
    followedSince: isGap || !before.followedSince ? readAt : before.followedSince,
  };

  // only what changed: every phone watching downloads each change
  const update: Record<string, unknown> = {gameId: game.id, checkedAt: node.checkedAt};
  if (before.checkedAt === 0 || before.followedSince !== node.followedSince) update.followedSince = node.followedSince;
  if (before.checkedAt === 0) update.game = current;
  else Object.assign(update, changedFields('game', before.game, current));
  if (before.checkedAt === 0 || before.markets.length !== node.markets.length) update.markets = node.markets;
  else
    node.markets.forEach((market, index) => {
      const old = before.markets[index];
      if (old.id !== market.id || withoutTime(old) !== withoutTime(market)) update['markets/' + index] = market;
    });
  await server.realtime.ref('live/' + game.id).update(update);
  memory.nodes.set(game.id, node);

  if (isOver(current)) {
    const batch = server.firestore.batch().set(server.firestore.doc('games/' + game.id), current);
    settlementDue(server, batch, current);
    await batch.commit();
    memory.nodes.delete(game.id);
    memory.idle.add(game.id);
  }
  return node;
}

/** one round over every game; says whether anyone needs another one soon */
async function pollRound(server: Server, openBetGameIds: readonly string[], memory: PollMemory): Promise<boolean> {
  const [{watched, present}, waiting] = await Promise.all([readWatched(server), waitingBets(server)]);
  const liveGameIdsOf = (bet: StoredBet) => bet.legs.filter(({phase}) => phase === 'live').map(({gameId}) => gameId);
  const gameIds = new Set([...watched, ...waiting.flatMap(liveGameIdsOf), ...openBetGameIds]);
  const games = await findLiveGames(server, gameIds, memory);
  const scoreboards = new Map<League, Promise<Game[]>>();
  for (const {league} of games) if (!scoreboards.has(league)) scoreboards.set(league, server.feeds.scoreboard(league));
  const nodes = new Map<string, LiveNode>();
  await runAll(
    'Reading a live game',
    games.map(async (game) => {
      const scoreboard = scoreboards.get(game.league) as Promise<Game[]>;
      nodes.set(game.id, await readGame(server, game, scoreboard, memory));
    }),
  );
  if (waiting.length) await endHolds(server, waiting, nodes, present);
  const read = [...nodes.values()].map(({game}) => game);
  await followBonus(server, read, memory.bonus);
  await followProps(server, read, memory.props);
  return waiting.length > 0 || watched.some((id) => memory.nodes.has(id));
}

export async function pollLive(server: Server, holder: string): Promise<'idle' | 'busy' | 'done'> {
  const startedAt = server.now();
  const [{watched}, waiting, openLive] = await Promise.all([
    readWatched(server),
    waitingBets(server),
    readAll<StoredBet>(liveBets(server).where('isUnsettled', '==', true).where('hasLiveLeg', '==', true)),
  ]);
  const openBetGameIds = openLive.flatMap(({legs}) =>
    legs.filter(({phase, result}) => phase === 'live' && result === 'open').map(({gameId}) => gameId),
  );
  if (!watched.length && !waiting.length && !openBetGameIds.length) return 'idle';
  while (!(await holdLease(server, holder))) {
    if (server.now() - startedAt >= TAKEOVER) return 'busy';
    await server.sleep(SECOND);
  }
  const memory: PollMemory = {nodes: new Map(), idle: new Set(), props: createPropMemory(), bonus: new Map()};
  try {
    for (;;) {
      const roundAt = server.now();
      // a game with only open bets on it, and nobody watching, is read once a minute
      const isWatched = await pollRound(server, openBetGameIds, memory);
      const nextAt = Math.max(server.now(), roundAt + ROUND);
      if (!isWatched || nextAt - startedAt >= RUN) return 'done';
      await server.sleep(nextAt - server.now());
      if (!(await holdLease(server, holder))) return 'busy';
    }
  } finally {
    await releaseLease(server, holder);
    await finishSending(server.push);
  }
}
