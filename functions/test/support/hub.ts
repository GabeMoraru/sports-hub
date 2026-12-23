// A hub on the Firebase emulators with made-up feeds and a clock the test turns. Run through npm run test:server.
import {deleteApp, initializeApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {getFirestore} from 'firebase-admin/firestore';
import {readFile} from 'node:fs/promises';
import {after, beforeEach} from 'node:test';
import type {PlayerLine} from '../../../src/model/settlement.ts';
import type {Bet, Game, GameSituation, Market, PlayerStats, SelectionSide} from '../../../src/model/types.ts';
import type {Play} from '../../src/feeds/index.ts';
import type {FeedSource, PropsRequest} from '../../src/feedSource.ts';
import type {Refusal} from '../../src/refusal.ts';
import {HOUR, type Server, type StoredBet, type StoredWeek} from '../../src/server.ts';
import './crowding.ts';

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!firestoreHost || !databaseHost) throw new Error('The emulators are not running: use npm run test:server');
const emulatorProject = process.env.GCLOUD_PROJECT ?? 'demo-sports-hub';
if (!emulatorProject.startsWith('demo-')) throw new Error('Tests only ever run in a demo- project');
// test files run side by side on the same emulators, each in a project of its own
const projectId = `${emulatorProject}-${process.pid}`;
const app = initializeApp({projectId, databaseURL: `http://${databaseHost}?ns=${projectId}-default-rtdb`});
const firestore = getFirestore(app);
const realtime = getDatabase(app);
// for their indexes: a query without one is refused
await fetch(`http://${databaseHost}/.settings/rules.json?ns=${projectId}-default-rtdb`, {
  method: 'PUT',
  headers: {authorization: 'Bearer owner'},
  body: await readFile(new URL('../../../database.rules.json', import.meta.url), 'utf8'),
});

/** Thursday, October 8, 2026, noon in New York */
export const THURSDAY = Date.parse('2026-10-08T16:00:00Z');
export const MONDAY_NIGHT = Date.parse('2026-10-13T00:15:00Z');
export const NEXT_TUESDAY = Date.parse('2026-10-13T10:00:00Z');
export const WEEK_ID = 's1-w1';

/** what the feeds say, for the test to change */
export const feeds = {
  games: new Map<string, Game>(),
  markets: new Map<string, Market[]>(),
  props: new Map<string, Market[]>(),
  plays: new Map<string, Play[]>(),
  boxScores: new Map<string, Record<string, PlayerLine>>(),
  /** the numbers so far, by game and player */
  playerStats: new Map<string, Record<string, PlayerStats>>(),
  /** NBA games' fouls and timeouts */
  situations: new Map<string, GameSituation>(),
  /** games whose play-by-play cannot be read */
  brokenPlays: new Set<string>(),
  /** SportsGameOdds events used */
  events: 0,
  reads: {scoreboard: 0, gameOdds: 0, props: 0, playerStats: 0},
  requests: [] as PropsRequest[],
  /** set to make every read fail */
  isDown: false,
  /** runs while a price is being read: what happens in the middle of a request */
  duringOdds: null as (() => Promise<void> | void) | null,
};
const clock = {now: THURSDAY};
export const setClock = (at: number) => void (clock.now = at);
export const passTime = (milliseconds: number) => void (clock.now += milliseconds);

const source: FeedSource = {
  async scoreboard(league) {
    feeds.reads.scoreboard++;
    if (feeds.isDown) throw new Error('the feed is down');
    return [...feeds.games.values()].filter((game) => game.league === league);
  },
  async gameOdds(_league, gameId) {
    feeds.reads.gameOdds++;
    if (feeds.isDown) throw new Error('the feed is down');
    const markets = feeds.markets.get(gameId) ?? [];
    await feeds.duringOdds?.();
    return markets.map((market) => ({...market, checkedAt: clock.now, movedAt: clock.now}));
  },
  async props(request) {
    feeds.reads.props++;
    feeds.requests.push(request);
    const {game, maximumEvents} = request;
    const events = game.league === 'nba' || game.league === 'mlb' ? 0 : Math.min(maximumEvents, 1);
    feeds.events += events;
    const markets = (feeds.props.get(game.id) ?? []).map((market) => ({...market, checkedAt: clock.now}));
    return {games: [{gameId: game.id, sgoEventId: 'event-' + game.id, markets}], events};
  },
  async plays(_league, gameId) {
    if (feeds.brokenPlays.has(gameId)) throw new Error('no plays');
    return feeds.plays.get(gameId) ?? [];
  },
  async situation({id}) {
    if (feeds.isDown) throw new Error('the feed is down');
    return feeds.situations.get(id) ?? null;
  },
  async playerStats({id}) {
    feeds.reads.playerStats++;
    if (feeds.isDown) throw new Error('the feed is down');
    return feeds.playerStats.get(id) ?? {};
  },
  boxScore: async ({id}) => (feeds.boxScores.has(id) ? {players: feeds.boxScores.get(id) ?? null} : null),
};
export const server: Server = {
  firestore,
  realtime,
  feeds: source,
  now: () => clock.now,
  // time passes at once
  sleep: async (milliseconds) => passTime(milliseconds),
};

beforeEach(async () => {
  await fetch(`http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  await realtime.ref().remove();
  for (const map of [
    feeds.games,
    feeds.markets,
    feeds.props,
    feeds.plays,
    feeds.playerStats,
    feeds.situations,
    feeds.boxScores,
    feeds.brokenPlays,
  ])
    map.clear();
  Object.assign(feeds, {events: 0, requests: [], isDown: false, duringOdds: null});
  feeds.reads = {scoreboard: 0, gameOdds: 0, props: 0, playerStats: 0};
  clock.now = THURSDAY;
});
after(() => deleteApp(app));

// ---- made-up people, games and bets

export async function addMember(id: string) {
  await firestore.doc('members/' + id).set({id, username: id, photoUrl: '', tier: 'bronze', joinedAt: THURSDAY - HOUR});
}
export async function addWeek(change: Partial<StoredWeek> = {}): Promise<StoredWeek> {
  const week: StoredWeek = {
    id: WEEK_ID,
    seasonId: 's1',
    number: 1,
    stage: 'regular',
    opensAt: Date.parse('2026-10-06T10:00:00Z'),
    bettingClosesAt: MONDAY_NIGHT,
    finalizesAt: NEXT_TUESDAY,
    boostedGameId: null,
    status: 'open',
    ...change,
  };
  await firestore.doc('weeks/' + week.id).set(week);
  await firestore.doc('seasons/' + week.seasonId).set({
    seasonId: week.seasonId,
    standings: [],
    headToHead: [],
    bracket: [],
    seeds: [],
    plate: [],
    plateHolderId: null,
    isFinished: false,
  });
  return week;
}
const team = (id: string) => ({
  id,
  abbreviation: 'T' + id,
  name: 'Team ' + id,
  color: '#112233',
  alternateColor: '#ffffff',
  logoUrl: '',
});
export async function addGame(id: string, change: Partial<Game> = {}): Promise<Game> {
  const game: Game = {
    id,
    league: 'nba',
    startsAt: THURSDAY + 3 * HOUR,
    state: 'scheduled',
    home: team('1'),
    away: team('2'),
    homeScore: null,
    awayScore: null,
    clockLabel: '',
    ...change,
  };
  feeds.games.set(id, game);
  await firestore.doc('games/' + id).set(game);
  // as the boards do
  if (game.state === 'live') await realtime.ref(`playing/${game.league}/${id}`).set(true);
  return game;
}
/** a point spread, home at `line`; live when asked */
export function setSpread(
  gameId: string,
  price = -110,
  {line = -3.5, live = false, status = 'open' as Market['status']} = {},
) {
  const id = `${gameId}:spread${live ? ':live' : ''}`;
  const market: Market = {
    id,
    gameId,
    kind: 'spread',
    phase: live ? 'live' : 'pregame',
    status,
    selections: [
      {id: id + ':home', side: 'home', line, price},
      {id: id + ':away', side: 'away', line: -line, price: -110},
    ],
    prop: null,
    checkedAt: 0,
    movedAt: 0,
  };
  feeds.markets.set(gameId, [...(feeds.markets.get(gameId) ?? []).filter((old) => old.id !== id), market]);
}

let requests = 0;
export function slip(gameId: string, change: Record<string, unknown> = {}, leg: Record<string, unknown> = {}) {
  return {
    requestId: 'request-' + ++requests,
    legs: [{marketId: gameId + ':spread', side: 'home' as SelectionSide, seenLine: -3.5, seenPrice: -110, ...leg}],
    stake: 100,
    useBoost: false,
    isAllIn: false,
    isShared: false,
    ...change,
  };
}

/** a won bet written straight into the database: five of them make a week count */
export const wonBet = (
  id: string,
  memberId: string,
  weekId: string,
): Bet & Pick<StoredBet, 'gameIds' | 'isStakePublic'> => ({
  id,
  memberId,
  weekId,
  stake: 150,
  payout: 286,
  boostPercent: 0,
  status: 'won',
  isAllIn: false,
  isPractice: false,
  isShared: false,
  isStakePublic: true,
  gameIds: ['401'],
  offeredPrice: null,
  offer: null,
  tailedBetId: null,
  fadedBetId: null,
  placedAt: 1,
  acceptedAt: 1,
  settledAt: 1,
  legs: [
    {
      gameId: '401',
      league: 'nba',
      marketId: '401:spread',
      marketKind: 'spread',
      phase: 'pregame',
      side: 'home',
      line: -3.5,
      price: -110,
      prop: null,
      label: 'Knicks -3.5',
      gameLabel: 'BOS @ NY',
      gameStartsAt: THURSDAY,
      result: 'won',
    },
  ],
});

// ---- what is stored

export const read = async <Value>(path: string) => (await firestore.doc(path).get()).data() as Value | undefined;
export const chipsOf = async (memberId: string, weekId = WEEK_ID) =>
  (await read<{chips: number}>(`weeks/${weekId}/bankrolls/${memberId}`))?.chips;
export const storedBet = async (id: string) => (await read<Bet>('bets/' + id)) as Bet;
export async function ledgerOf(memberId: string) {
  const {docs} = await firestore.collection('ledger').where('memberId', '==', memberId).get();
  return docs.map((entry) => entry.data() as {id: string; kind: string; chips: number; weekId: string});
}
/** the bankroll always equals the ledger */
export async function isLedgerRight(memberId: string, weekId = WEEK_ID) {
  const sum = (await ledgerOf(memberId))
    .filter((e) => e.weekId === weekId)
    .reduce((total, {chips}) => total + chips, 0);
  return sum === (await chipsOf(memberId, weekId));
}
/** the code a call was refused with, or 'accepted' */
export async function codeOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return 'accepted';
  } catch (error) {
    const {callCode, code} = error as Refusal;
    if (!callCode && !code) throw error;
    return callCode ?? code;
  }
}
