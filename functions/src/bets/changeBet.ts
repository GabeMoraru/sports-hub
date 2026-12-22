/* Every change to a stored bet: read it and all it touches, let the rules decide, store the result. Running the same
   change twice changes nothing the second time. */
import type {GameFacts} from '../../../src/model/settlement.ts';
import type {Bet, Game, LedgerEntry} from '../../../src/model/types.ts';
import type {Server, StoredBet, StoredWeek} from '../server.ts';
import {bankrollOf, writeBet, type Bankroll, type BetChange} from './writeBet.ts';

export interface BetSituation {
  week: StoredWeek;
  now: number;
}
interface ChangeOptions {
  facts?: readonly GameFacts[];
  /** extra fields to store, worked out from the changed bet */
  notes?: (next: Bet, before: StoredBet) => BetChange['notes'];
  /** the week's own closing: the only change allowed once its results are being worked out */
  isClosingOut?: boolean;
  /** the owner putting a final week right (weeks/correctWeek.ts) */
  isCorrection?: boolean;
}

/** `change` returns the same object for "no change". Null when the bet does not exist. */
export async function changeBet(
  server: Server,
  betId: string,
  change: (bet: StoredBet, situation: BetSituation) => Bet,
  {facts, notes, isClosingOut = false, isCorrection = false}: ChangeOptions = {},
): Promise<StoredBet | null> {
  const {firestore} = server;
  return firestore.runTransaction(async (transaction) => {
    const found = await transaction.get(firestore.doc('bets/' + betId));
    if (!found.exists) return null;
    const before = found.data() as StoredBet;
    const {memberId, weekId, gameIds} = before;
    const [weekFound, bankrollFound, ...gamesFound] = await transaction.getAll(
      firestore.doc('weeks/' + weekId),
      bankrollOf(server, weekId, memberId),
      ...gameIds.map((id) => firestore.doc('games/' + id)),
    );
    const week = weekFound.data() as StoredWeek | undefined;
    if (!week) throw new Error(`Bet ${betId} belongs to a week that does not exist: ${weekId}`);
    if ((week.status === 'final' && !isCorrection) || (week.isFinalizing && !isClosingOut)) return before;
    const entries = await transaction.get(firestore.collection('ledger').where('betId', '==', betId));

    const next = change(before, {week, now: server.now()});
    return writeBet(server, transaction, {
      before,
      next,
      week,
      games: gamesFound.flatMap((game) => (game.exists ? [game.data() as Game] : [])),
      chips: (bankrollFound.data() as Bankroll | undefined)?.chips ?? null,
      ledger: entries.docs.map((entry) => entry.data() as LedgerEntry),
      facts,
      notes: notes?.(next, before),
    });
  });
}
