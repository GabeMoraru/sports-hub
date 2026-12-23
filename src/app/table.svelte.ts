/* The standings and the bracket, as the signed-in member may see them now, and which reveals (everyone's profit when
   betting closes, a round of the playoffs, a season's champion) that member has already watched. */
import {persisted} from '../kit/persisted.svelte.ts';
import {weekTable, type WeekRow} from '../model/table.ts';
import type {PublicBet} from '../model/visibility.ts';
import {hub} from './hub.svelte.ts';
import {isOnMyWaitingTicket, shownChips, unseenResults} from './unseenResults.svelte.ts';

/** A season leaves about 80 marks a member, and its first is asked for until its end: the last champion's crowning. */
const REMEMBERED = 300;
/** exported for the tests' scenes, which start with nothing watched */
export const watchedReveals = persisted('watchedReveals', 1, (saved) => {
  const ids = (saved as {ids?: unknown} | null)?.ids;
  return {ids: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(-REMEMBERED) : []};
});
/** one per member: two people can share a phone */
const revealId = (what: string) => `${hub.memberId ?? ''}|${what}`;
export const hasWatched = (what: string) => watchedReveals.value.ids.includes(revealId(what));
export function markWatched(what: string) {
  if (!hasWatched(what)) watchedReveals.value.ids = [...watchedReveals.value.ids, revealId(what)].slice(-REMEMBERED);
}

export const isBettingClosed = () => !!hub.week && hub.week.status !== 'open';

/** every bet of everyone's I may see; null while loading. `isWatching`: my unseen results count as in, not as running */
export function visibleBets(isWatching = false): PublicBet[] | null {
  // A result I have not seen yet is still running, as far as a table tells. A bet turned away is not held back: its chips are
  // in the bankroll again, and counting them as running too would show them twice.
  const waiting = isWatching
    ? []
    : unseenResults()
        .filter((bet) => bet.status !== 'rejected')
        .map((bet) => bet.id);
  const myBets = hub.myBets?.map((bet) => (waiting.includes(bet.id) ? {...bet, status: 'open' as const} : bet));
  return hub.otherBets && myBets ? [...myBets, ...hub.otherBets] : null;
}

/** The week's table. `isClosed` false: as it stood while bankrolls were hidden. `isWatching`: for someone who is watching
    the games decide it (stretch.svelte.ts), with my results as they come in */
export const weekRows = (isClosed = isBettingClosed(), isWatching = false): readonly WeekRow[] =>
  isClosed === isBettingClosed() && !isWatching ? rowsNow : rowsOf(isClosed, isWatching);
/** the one nearly everybody asks for, worked out once a change */
const rowsNow = $derived(rowsOf(isBettingClosed(), false));
function rowsOf(isClosed: boolean, isWatching: boolean): WeekRow[] {
  if (!hub.week || !hub.members) return [];

  const ranks = new Map((hub.standings ?? []).map((row) => [row.memberId, row.rank]));
  const memberIds = hub.members
    .map((member) => member.id)
    .sort((a, b) => (ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity) || (a < b ? -1 : 1));
  const bets = visibleBets(isWatching);
  const bankrolls: Record<string, number> = isClosed ? {...hub.bankrolls} : {};
  const chips = isWatching ? hub.chips : shownChips();
  if (hub.memberId) {
    if (chips === null) delete bankrolls[hub.memberId];
    else bankrolls[hub.memberId] = chips;
  }
  const {id: weekId, bettingClosesAt} = hub.week;
  return weekTable({weekId, memberIds, bets, bankrolls, bettingClosesAt, isClosed});
}

/** a member's profit this week out of `weekRows()`, the one number every screen says; null: hidden, held or not known */
export const profitIn = (rows: readonly WeekRow[], memberId: string) =>
  rows.find((row) => row.memberId === memberId)?.profit ?? null;

/** everyone's profit is public and this member has not watched it revealed yet */
export const areBankrollsWaiting = () =>
  isBettingClosed() && Object.keys(hub.bankrolls).length > 1 && !hasWatched('week ' + hub.week!.id);
/** The one rule for every screen: everyone's profits are public, and this member has watched them turn over (in the
    turnover, on the table or in the home stretch). Until then nothing says how anyone else's week is going, my place in it
    included. */
export const areEveryonesProfitsOut = () =>
  isBettingClosed() && (hasWatched('week ' + hub.week!.id) || hub.members?.length === 1);
/** a member's profit of `weekRows()` as any screen but the table's own reveal may say it: mine, and theirs once they are out */
export const shownProfitIn = (rows: readonly WeekRow[], memberId: string) =>
  memberId === hub.memberId || areEveryonesProfitsOut() ? profitIn(rows, memberId) : null;
/** The others' bets as a member's page and a game show them: their chips as before betting closed until everyone's have
    turned over, and no group parlay whose result I have yet to watch on my own ticket. */
export function shownOtherBets(): PublicBet[] | null {
  const bets = hub.otherBets?.filter((bet) => !isOnMyWaitingTicket(bet)) ?? null;
  if (!isBettingClosed() || areEveryonesProfitsOut()) return bets;
  return bets && bets.map((bet) => ({...bet, stake: null, payout: null, isAllIn: null, isPractice: null}));
}
export const markBankrollsWatched = () => hub.week && markWatched('week ' + hub.week.id);

/** the home stretch's two: the week run from level, once, and its winner */
export const isReplayWaiting = () => !hasWatched('stretch ' + hub.week?.id);
export const markReplayWatched = () => markWatched('stretch ' + hub.week?.id);
export const isFinishWaiting = () => !hasWatched('finish ' + hub.week?.id);
export const markFinishWatched = () => markWatched('finish ' + hub.week?.id);

/** which of the two tables is open, kept while another screen covers it */
export const standingsView = $state({tab: 'week' as 'week' | 'season'});
