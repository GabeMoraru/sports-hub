/* The standings and the bracket, as the signed-in member may see them now, and which of their two reveals (everyone's
   profit when betting closes, a season's champion) that member has already watched. */
import {persisted} from '../kit/persisted.svelte.ts';
import {championOf} from '../model/season.ts';
import {weekTable, type WeekRow} from '../model/table.ts';
import type {PublicBet} from '../model/visibility.ts';
import {hub} from './hub.svelte.ts';
import {shownChips, unseenResults} from './unseenResults.svelte.ts';

const REMEMBERED = 40;
const watched = persisted('watchedReveals', 1, (saved) => {
  const ids = (saved as {ids?: unknown} | null)?.ids;
  return {ids: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(-REMEMBERED) : []};
});
/** one per member: two people can share a phone */
const revealId = (what: string) => `${hub.memberId ?? ''}|${what}`;
const hasWatched = (what: string) => watched.value.ids.includes(revealId(what));
function markWatched(what: string) {
  if (!hasWatched(what)) watched.value.ids = [...watched.value.ids, revealId(what)].slice(-REMEMBERED);
}

export const isBettingClosed = () => !!hub.week && hub.week.status !== 'open';

/** the week's table. `isClosed` false: as it stood while bankrolls were hidden */
export function weekRows(isClosed = isBettingClosed()): WeekRow[] {
  if (!hub.week || !hub.members) return [];
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- scratch for one pass, never state
  const ranks = new Map((hub.standings ?? []).map((row) => [row.memberId, row.rank]));
  const memberIds = hub.members
    .map((member) => member.id)
    .sort((a, b) => (ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity) || (a < b ? -1 : 1));
  // a result I have not seen yet is still running, as far as this table tells. A bet turned away is not held back: its
  // chips are in the bankroll again, and counting them as running too would show them twice.
  const waiting = unseenResults()
    .filter((bet) => bet.status !== 'rejected')
    .map((bet) => bet.id);
  const myBets = hub.myBets?.map((bet) => (waiting.includes(bet.id) ? {...bet, status: 'open' as const} : bet));
  const bets: PublicBet[] | null = hub.otherBets && myBets ? [...myBets, ...hub.otherBets] : null;
  const bankrolls: Record<string, number> = isClosed ? {...hub.bankrolls} : {};
  const chips = shownChips();
  if (hub.memberId) {
    if (chips === null) delete bankrolls[hub.memberId];
    else bankrolls[hub.memberId] = chips;
  }
  return weekTable({weekId: hub.week.id, memberIds, bets, bankrolls, isClosed});
}

/** a member's profit this week out of `weekRows()`, the one number every screen says; null: hidden, held or not known */
export const profitIn = (rows: readonly WeekRow[], memberId: string) =>
  rows.find((row) => row.memberId === memberId)?.profit ?? null;

/** everyone's profit is public and this member has not watched it revealed yet */
export const areBankrollsWaiting = () =>
  isBettingClosed() && Object.keys(hub.bankrolls).length > 1 && !hasWatched('week ' + hub.week!.id);
export const markBankrollsWatched = () => hub.week && markWatched('week ' + hub.week.id);

export const championId = () => championOf(hub.bracket ?? []);
export const isCrownWaiting = () => !!championId() && !hasWatched('crown ' + hub.week?.seasonId);
export const markCrownWatched = () => markWatched('crown ' + hub.week?.seasonId);

/** which of the two tables is open, kept while another screen covers it */
export const standingsView = $state({tab: 'week' as 'week' | 'season'});
