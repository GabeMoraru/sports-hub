/* What every handler is given: the two databases, the feeds, the clock. Tests pass the emulators, made-up feeds and a
   clock of their own. */
import type {Database} from 'firebase-admin/database';
import type {DocumentReference, Firestore, Query, QueryDocumentSnapshot, WriteBatch} from 'firebase-admin/firestore';
import type {Bet, Game, League, Market, Week, WeekResult} from '../../src/model/types.ts';
import type {FeedSource} from './feedSource.ts';
import type {Push} from './push/sender.ts';

export interface Server {
  firestore: Firestore;
  realtime: Database;
  feeds: FeedSource;
  now(): number;
  sleep(milliseconds: number): Promise<void>;
  /** notifications; left out where nothing is sent: no key, most tests, the owner's scripts */
  push?: Push;
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** "not at any time", for a field a query compares */
export const NEVER = Number.MAX_SAFE_INTEGER;

/** bets/{betId}: `Bet` plus what the server needs to find it, show it and settle it */
export interface StoredBet extends Bet {
  gameIds: string[];
  hasLiveLeg: boolean;
  /** open, pending or oddsChanged */
  isUnsettled: boolean;
  /** publicBets has a copy, and whether that copy carries the stake */
  isPublic: boolean;
  isStakePublic: boolean;
  /** the latest start of its games: well past it, the bet should have been graded */
  lastGameStartsAt: number;
  /** when to look again whether others may see it */
  revealAt: number;
  /** when to check it for past posting; null when there is nothing to check */
  auditAt: number | null;
  /** by leg: when its market had last moved as the bet was accepted */
  lineMovedAt: number[];
  /** what the server itself read as a live bet was placed, by leg; null for a pregame bet */
  quote: {at: number; legs: {line: number | null; price: number}[]} | null;
}

/** weeks/{weekId} */
export interface StoredWeek extends Week {
  results?: WeekResult[];
  /** the results are being worked out: no bet of this week changes any more */
  isFinalizing?: boolean;
}

/** boards/{league} */
export interface StoredBoard {
  league: League;
  games: Game[];
  markets: Market[];
  checkedAt: number;
  /** what boardChanges/{league} names (src/model/board.ts) */
  writtenAt?: number;
}

/** props/{gameId} */
export interface StoredProps {
  gameId: string;
  markets: Market[];
  checkedAt: number;
}

/** ESPN's ids are digits: anything else from the phone is refused before it reaches a path */
export const isGameId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,20}$/.test(value);
/** an object with fields, never a list */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const isDocumentId = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w.:-]{1,200}$/.test(value) && !/^\.{1,2}$|^__.*__$/.test(value);

/** the server's own notes: no rule opens this collection to anyone */
export const serverNote = (server: Server, name: string): DocumentReference =>
  server.firestore.collection('server').doc(name);

export async function readGames(server: Server, gameIds: readonly string[]): Promise<Game[]> {
  if (!gameIds.length) return [];
  const found = await server.firestore.getAll(...gameIds.map((id) => server.firestore.doc('games/' + id)));
  return found.flatMap((snapshot) => (snapshot.exists ? [snapshot.data() as Game] : []));
}

export async function readNewestWeek(server: Server): Promise<StoredWeek | null> {
  const {docs} = await server.firestore.collection('weeks').orderBy('opensAt', 'desc').limit(1).get();
  return docs.length ? (docs[0].data() as StoredWeek) : null;
}

/** Runs every task, then reports the ones that failed: one bad game or league never stops the others. */
export async function runAll(what: string, tasks: readonly Promise<unknown>[]): Promise<number> {
  const outcomes = await Promise.allSettled(tasks);
  const failures = outcomes.filter((outcome) => outcome.status === 'rejected');
  for (const {reason} of failures) console.error(what + ' failed', reason);
  return failures.length;
}

/** one task after another in a few lanes: a whole week's bets at once would overrun a small instance */
export async function inLanes<Item>(items: readonly Item[], work: (item: Item) => Promise<unknown>, lanes = 8) {
  const waiting = [...items];
  const lane = async () => {
    for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await work(item);
  };
  await Promise.all(Array.from({length: lanes}, lane));
}

/** Work on each bet, several members at once but never two bets of one: they share a bankroll and would only wait for
    each other. */
export async function forEachBet(bets: readonly StoredBet[], work: (bet: StoredBet) => Promise<unknown>) {
  const byMember = [...Map.groupBy(bets, ({memberId}) => memberId).values()];
  await inLanes(byMember, async (own) => {
    for (const bet of own) await work(bet);
  });
}

/** any number of writes, 400 to a batch. Each batch is all or nothing, the whole is not: use it only to redo work. */
export async function writeInBatches(server: Server, writes: readonly ((batch: WriteBatch) => void)[]): Promise<void> {
  for (let start = 0; start < writes.length; start += 400) {
    const batch = server.firestore.batch();
    for (const write of writes.slice(start, start + 400)) write(batch);
    await batch.commit();
  }
}

export async function readAll<Value>(query: Query): Promise<Value[]> {
  const {docs} = await query.get();
  return docs.map((found: QueryDocumentSnapshot) => found.data() as Value);
}
