/* The one way a bet is stored: with its ledger entries, the bankroll they add up to, the copy others may see and its
   feed items, all in one transaction. */
import type {Transaction} from 'firebase-admin/firestore';
import {feedItemsFor, sharedBetItem} from '../../../src/model/feed.ts';
import {isUnsettled} from '../../../src/model/limits.ts';
import {ledgerFor, weeklyBankrollEntry, type GameFacts} from '../../../src/model/settlement.ts';
import type {Bet, FeedItem, FeedKind, Game, LedgerEntry} from '../../../src/model/types.ts';
import {publicCopy} from '../../../src/model/visibility.ts';
import {queueResult} from '../push/queue.ts';
import {isCalledOff} from './settlementDue.ts';
import {HOUR, MINUTE, NEVER, type Server, type StoredBet, type StoredWeek} from '../server.ts';

/** weeks/{weekId}/bankrolls/{memberId}: the sum of the ledger, kept beside it */
export interface Bankroll {
  memberId: string;
  weekId: string;
  chips: number;
}

export const bankrollOf = (server: Server, weekId: string, memberId: string) =>
  server.firestore.doc(`weeks/${weekId}/bankrolls/${memberId}`);
const ledgerEntry = (server: Server, entry: LedgerEntry) => server.firestore.doc('ledger/' + entry.id);

/** a member's fresh chips for a week */
export function weeklyBankroll(server: Server, weekId: string, memberId: string) {
  const entry = weeklyBankrollEntry(memberId, weekId, server.now());
  const bankroll: Bankroll = {memberId, weekId, chips: entry.chips};
  return {bankroll, reference: bankrollOf(server, weekId, memberId), entry, entryReference: ledgerEntry(server, entry)};
}

/** the bet as the phone and the rules know it */
export function plainBet(stored: StoredBet): Bet {
  const {
    gameIds: _gameIds,
    hasLiveLeg: _hasLiveLeg,
    isUnsettled: _isUnsettled,
    isPublic: _isPublic,
    isStakePublic: _isStakePublic,
    lastGameStartsAt: _lastGameStartsAt,
    revealAt: _revealAt,
    auditAt: _auditAt,
    lineMovedAt: _lineMovedAt,
    quote: _quote,
    ...bet
  } = stored;
  return bet;
}

const SETTLED_KINDS: readonly FeedKind[] = ['allIn', 'bigWin', 'badBeat', 'bust'];
const isGraded = ({status}: Bet) => status === 'won' || status === 'lost' || status === 'push' || status === 'void';

export interface BetChange {
  /** null for a new bet */
  before: StoredBet | null;
  next: Bet;
  week: StoredWeek;
  games: readonly Game[];
  /** null when the member has no bankroll document yet */
  chips: number | null;
  /** the bet's own entries */
  ledger: readonly LedgerEntry[];
  /** final scores and player statistics, for the words in the feed */
  facts?: readonly GameFacts[];
  notes?: Partial<Pick<StoredBet, 'auditAt' | 'lineMovedAt' | 'quote'>>;
}

/** Call it after every other read of the transaction: it reads what it still needs, then writes. */
export async function writeBet(server: Server, transaction: Transaction, change: BetChange): Promise<StoredBet> {
  const {before, next, week, games, ledger} = change;
  const {firestore} = server;
  const now = server.now();
  const {id, memberId} = next;
  const publicReference = firestore.doc('publicBets/' + id);

  const copy = publicCopy(plainBet(next as StoredBet), week, games, now);
  const lastGameStartsAt = Math.max(...next.legs.map((leg) => leg.gameStartsAt));
  // a game that was called off is not about to start
  const nextRevealAt = now + (games.some(isCalledOff) ? HOUR : 2 * MINUTE);
  const isWaiting = next.status === 'pending' || next.status === 'oddsChanged' || next.status === 'rejected';
  const stored: StoredBet = {
    // `next` may still carry the old notes: every one of them is worked out again
    ...next,
    gameIds: [...new Set(next.legs.map((leg) => leg.gameId))],
    hasLiveLeg: next.legs.some((leg) => leg.phase === 'live'),
    isUnsettled: isUnsettled(next),
    isPublic: copy !== null,
    isStakePublic: copy !== null && copy.stake !== null,
    lastGameStartsAt,
    // a late start is looked at again soon; a bet nobody may see yet, for another reason, when it changes
    revealAt: copy || isWaiting ? NEVER : lastGameStartsAt > now ? lastGameStartsAt : nextRevealAt,
    auditAt: before?.auditAt ?? null,
    lineMovedAt: before?.lineMovedAt ?? [],
    quote: before?.quote ?? null,
    ...change.notes,
  };
  const isUnchanged =
    before !== null &&
    next === before &&
    before.isPublic === stored.isPublic &&
    before.isStakePublic === stored.isStakePublic &&
    before.auditAt === stored.auditAt &&
    before.revealAt === stored.revealAt;
  if (isUnchanged) return before;

  const added = ledgerFor(next, ledger, now);
  const fresh = change.chips === null ? weeklyBankroll(server, week.id, memberId) : null;
  const chips = (change.chips ?? fresh?.bankroll.chips ?? 0) + added.reduce((sum, entry) => sum + entry.chips, 0);

  // ---- what everyone hears about it, once they may see it
  const items: FeedItem[] = [];
  const isNewlyPublic = stored.isPublic && !before?.isPublic;
  const shared = isNewlyPublic ? sharedBetItem(next, now) : null;
  if (shared) items.push(shared);
  const isRegraded = before?.status !== next.status;
  // betting has closed: what the bet said about its bettor's chips comes out too
  const isNewlyWhole = stored.isStakePublic && !before?.isStakePublic;
  const isNews = isGraded(next) && stored.isPublic && (isNewlyPublic || isNewlyWhole || isRegraded);
  if (isNews) {
    const bets = firestore.collection('bets').where('memberId', '==', memberId).where('weekId', '==', week.id);
    const weekBets = (await transaction.get(bets)).docs.map((found) => found.data() as StoredBet);
    const facts = change.facts ?? games.map((game): GameFacts => ({...game, players: null}));
    const withThis = [...weekBets.filter((bet) => bet.id !== id), next];
    items.push(
      ...feedItemsFor(next, {facts, bankroll: chips, weekBets: withThis, at: now, isClosed: stored.isStakePublic}),
    );
  }
  const settledReferences = SETTLED_KINDS.map((kind) => firestore.doc(`feed/${id}:${kind}`));
  const posted = isNews ? await transaction.getAll(...settledReferences) : [];

  // ---- the writes
  if (fresh) transaction.set(fresh.entryReference, fresh.entry);
  for (const entry of added) transaction.create(ledgerEntry(server, entry), entry);
  if (fresh || added.length) {
    const bankroll: Bankroll = {memberId, weekId: week.id, chips};
    transaction.set(bankrollOf(server, week.id, memberId), bankroll);
  }
  transaction.set(firestore.doc('bets/' + id), stored);
  if (copy) transaction.set(publicReference, copy);
  else if (before?.isPublic) transaction.delete(publicReference);
  for (const item of items) {
    const old = posted.find((snapshot) => snapshot.id === item.id)?.data() as FeedItem | undefined;
    transaction.set(firestore.doc('feed/' + item.id), old ? {...item, at: old.at, reactions: old.reactions} : item);
  }
  // a corrected result takes back what it said before
  if (isRegraded)
    for (const old of posted) if (old.exists && !items.some((item) => item.id === old.id)) transaction.delete(old.ref);
  queueResult(server, transaction, before, stored);
  return stored;
}
