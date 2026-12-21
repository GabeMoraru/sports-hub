/* SportsGameOdds sells 2,500 events per 30 days and 10 requests a minute. Every read is counted before it is made, in
   the transaction that claims it, so a crash can only leave the count too high. */
import type {DocumentSnapshot, Transaction} from 'firebase-admin/firestore';
import {DAY, MINUTE, serverNote, type Server} from '../server.ts';

/** opening a game stops costing here, so that bets can still be checked: they may use a little more */
const MONTHLY_EVENTS = {browsing: 2100, bet: 2400};
/** one busy Saturday may not empty the month */
const DAILY_EVENTS = {browsing: 300, bet: 450};
const REQUESTS_PER_MINUTE = 9;
const WINDOW_DAYS = 31;

interface SgoUse {
  /** events by day number since 1970 */
  days: Record<string, number>;
  recentRequests: number[];
}
export type SgoPurpose = 'browsing' | 'bet';

export const sgoUseNote = (server: Server) => serverNote(server, 'sgoBudget');
const useIn = (note: DocumentSnapshot) => (note.data() as SgoUse | undefined) ?? {days: {}, recentRequests: []};

/** how many of the `wanted` events may be spent now, already counted as spent; 0 for none */
export function spendSgoEvents(
  transaction: Transaction,
  note: DocumentSnapshot,
  {wanted, purpose, now}: {wanted: number; purpose: SgoPurpose; now: number},
): number {
  const use = useIn(note);
  const today = Math.floor(now / DAY);
  const days = Object.fromEntries(Object.entries(use.days).filter(([day]) => Number(day) > today - WINDOW_DAYS));
  const recentRequests = use.recentRequests.filter((at) => at > now - MINUTE);
  const usedToday = days[today] ?? 0;
  const used = Object.values(days).reduce((sum, events) => sum + events, 0);
  const events = Math.min(wanted, MONTHLY_EVENTS[purpose] - used, DAILY_EVENTS[purpose] - usedToday);
  if (events < 1 || recentRequests.length >= REQUESTS_PER_MINUTE) return 0;
  transaction.set(note.ref, {days: {...days, [today]: usedToday + events}, recentRequests: [...recentRequests, now]});
  return events;
}

/** gives back what a read was allowed but did not cost */
export async function returnSgoEvents(server: Server, events: number): Promise<void> {
  if (events <= 0) return;
  await server.firestore.runTransaction(async (transaction) => {
    const note = await transaction.get(sgoUseNote(server));
    const use = useIn(note);
    const today = Math.floor(server.now() / DAY);
    const left = Math.max(0, (use.days[today] ?? 0) - events);
    transaction.set(note.ref, {...use, days: {...use.days, [today]: left}});
  });
}
