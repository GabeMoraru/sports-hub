/* SportsGameOdds sells 2,500 events per 30 days and 10 requests a minute. Every read is counted before it is made, in
   the transaction that claims it, so a crash can only leave the count too high. */
import type {DocumentSnapshot, Transaction} from 'firebase-admin/firestore';
import {DAY, MINUTE, serverNote, type Server} from '../server.ts';

/** opening a game stops costing here, so that bets can still be checked: they may use a little more */
const MONTHLY_EVENTS = {browsing: 2100, bet: 2400};
/** one busy Saturday may not empty the month */
const DAILY_EVENTS = {browsing: 300, bet: 450};
/** what one member may set off in a day, in reads: after that they see the stored copy */
const READS_PER_MEMBER = {browsing: 8, bet: 20};
/** opening games may spend this share of the month at once, and the rest day by day */
const SPENDABLE_AT_ONCE = 0.3;
const REQUESTS_PER_MINUTE = 9;
const WINDOW_DAYS = 31;

interface SgoUse {
  /** events by day number since 1970 */
  days: Record<string, number>;
  recentRequests: number[];
  /** reads set off by each member on this day */
  members?: {day: number; reads: Record<string, Partial<Record<SgoPurpose, number>>>};
}
export type SgoPurpose = 'browsing' | 'bet';
export interface SgoReader {
  memberId: string;
  purpose: SgoPurpose;
}

export const sgoUseNote = (server: Server) => serverNote(server, 'sgoBudget');
const useIn = (note: DocumentSnapshot) => (note.data() as SgoUse | undefined) ?? {days: {}, recentRequests: []};

/** what opening games may have spent by this day of the calendar month */
function browsingPace(now: number): number {
  const date = new Date(now);
  const daysInMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  const share = SPENDABLE_AT_ONCE + (1 - SPENDABLE_AT_ONCE) * (date.getUTCDate() / daysInMonth);
  return Math.floor(MONTHLY_EVENTS.browsing * share);
}

/** how many of the `wanted` events may be spent now, already counted as spent; 0 for none */
export function spendSgoEvents(
  transaction: Transaction,
  note: DocumentSnapshot,
  {wanted, memberId, purpose, now}: SgoReader & {wanted: number; now: number},
): number {
  const use = useIn(note);
  const today = Math.floor(now / DAY);
  const days = Object.fromEntries(Object.entries(use.days).filter(([day]) => Number(day) > today - WINDOW_DAYS));
  const recentRequests = use.recentRequests.filter((at) => at > now - MINUTE);
  const usedToday = days[today] ?? 0;
  const used = Object.values(days).reduce((sum, events) => sum + events, 0);
  const monthStartsOn = today + 1 - new Date(now).getUTCDate();
  const usedThisMonth = Object.entries(days).reduce(
    (sum, [day, one]) => sum + (Number(day) >= monthStartsOn ? one : 0),
    0,
  );
  const paced = purpose === 'browsing' ? browsingPace(now) - usedThisMonth : Infinity;
  const events = Math.min(wanted, MONTHLY_EVENTS[purpose] - used, DAILY_EVENTS[purpose] - usedToday, paced);
  const reads = use.members?.day === today ? use.members.reads : {};
  const ownReads = reads[memberId]?.[purpose] ?? 0;
  if (events < 1 || recentRequests.length >= REQUESTS_PER_MINUTE || ownReads >= READS_PER_MEMBER[purpose]) return 0;
  const next: SgoUse = {
    days: {...days, [today]: usedToday + events},
    recentRequests: [...recentRequests, now],
    members: {day: today, reads: {...reads, [memberId]: {...reads[memberId], [purpose]: ownReads + 1}}},
  };
  transaction.set(note.ref, next);
  return events;
}

/** gives back what a read was allowed but did not cost; `unread`: whose read never reached SportsGameOdds */
export async function returnSgoEvents(server: Server, events: number, unread: SgoReader | null = null): Promise<void> {
  if (events <= 0) return;
  await server.firestore.runTransaction(async (transaction) => {
    const note = await transaction.get(sgoUseNote(server));
    const use = useIn(note);
    const today = Math.floor(server.now() / DAY);
    const left = Math.max(0, (use.days[today] ?? 0) - events);
    const next: SgoUse = {...use, days: {...use.days, [today]: left}};
    const own = unread && use.members?.day === today ? use.members.reads[unread.memberId] : null;
    if (unread && own && use.members)
      next.members = {
        day: today,
        reads: {
          ...use.members.reads,
          [unread.memberId]: {...own, [unread.purpose]: Math.max(0, (own[unread.purpose] ?? 0) - 1)},
        },
      };
    transaction.set(note.ref, next);
  });
}
