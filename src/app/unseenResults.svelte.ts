/* Bets settled since the person last looked: `unseenResults()` is the queue to reveal, the losses and pushes first
   (quick and honest), then the wins from the smallest to the biggest, which comes last. `markSeen(betId)` as each one
   is shown. Seen marks follow the account.
   Until then nothing gives them away: the bankroll and the week's profit show nothing at all, whether the results are good
   or bad (`isMyWeekHeld`, `shownChips`, `shownFeed`), a bet's own ticket stays as it was before its games ended
   (`isUnseen`), and a finished week's results hold back the season's table, my record and the bracket (`isMySeasonHeld`).
   Only the bet slip works with the true amount. */
import {untrack} from 'svelte';
import {persisted} from '../kit/persisted.svelte.ts';
import {loadSaved, storageKey} from '../kit/storage.ts';
import {chipsReturned} from '../model/settlement.ts';
import type {Bet, FeedItem} from '../model/types.ts';
import {hub} from './hub.svelte.ts';

/** on a device with no memory, anything settled longer ago than this counts as already seen */
const FIRST_LOOK_MS = 24 * 60 * 60 * 1000;
const REMEMBERED = 200;
const SETTLED: Bet['status'][] = ['won', 'lost', 'push', 'void', 'rejected'];

const seen = persisted('seenResults', 1, (saved) => {
  const {since, ids} = (saved ?? {}) as {since?: unknown; ids?: unknown};
  return {
    since: typeof since === 'number' ? since : Date.now() - FIRST_LOOK_MS,
    ids: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(-REMEMBERED) : [],
  };
});

// remembered from the first look on, so a result from before an absence is still waiting after it
const isFirstLook = loadSaved(storageKey('seenResults', 1)) === null;
$effect.root(() => {
  let written = false;
  $effect(() => {
    if (written || !isFirstLook || hub.status !== 'ready' || !hub.myBets) return;
    written = true;
    untrack(() => (seen.value = {...seen.value}));
  });
});

const wonChips = (bet: Bet) => (bet.status === 'won' ? bet.payout - bet.stake : 0);

/** worked out once a change: a table of fifty asks for it at every row */
const unseen = $derived(
  (hub.myBets ?? [])
    .filter(
      (bet) =>
        SETTLED.includes(bet.status) && (bet.settledAt ?? 0) > seen.value.since && !seen.value.ids.includes(bet.id),
    )
    .sort((a, b) => wonChips(a) - wonChips(b) || a.stake - b.stake || (a.settledAt ?? 0) - (b.settledAt ?? 0)),
);
export const unseenResults = (): readonly Bet[] => unseen;

/** results of this week are waiting: what my bankroll and my profit have become would give them away */
export const isMyWeekHeld = () =>
  unseenResults().some((bet) => bet.weekId === hub.week?.id && bet.status !== 'rejected' && !bet.isPractice);

/** is this settled bet still waiting to be watched? */
export const isUnseen = (betId: string) => unseenResults().some((bet) => bet.id === betId);

/** results of a week that is final are waiting: my place, my record and who I play next would give them away */
export const isMySeasonHeld = () =>
  unseenResults().some(
    (bet) =>
      bet.status !== 'rejected' && !bet.isPractice && (bet.weekId !== hub.week?.id || hub.week.status === 'final'),
  );

/** my bankroll as every screen but the bet slip shows it; null: loading, or held back */
export const shownChips = (): number | null => (isMyWeekHeld() ? null : hub.chips);

/**
 * My bankroll as far as I have seen results: the ones still waiting, and `unpaid` (on screen, not paid out yet), are not
 * in it. Null while loading, and when none of the results on screen belong to this week.
 */
export function chipsSoFar(onScreen: readonly Bet[], unpaid: readonly Bet[]): number | null {
  const isThisWeeks = (bet: Bet) => bet.weekId === hub.week?.id && !bet.isPractice;
  if (hub.chips === null || !onScreen.some(isThisWeeks)) return null;
  const waiting = [...unseen, ...unpaid.filter(({id}) => !unseen.some((bet) => bet.id === id))].filter(isThisWeeks);
  return Math.max(0, hub.chips - waiting.reduce((sum, bet) => sum + chipsReturned(bet), 0));
}

const waitingGroups = () => unseenResults().flatMap(({groupParlay}) => groupParlay?.id ?? []);
/** another member's bet on a group parlay whose result I have not seen: what became of it for them is what became of mine */
export const isOnMyWaitingTicket = ({groupParlay}: Pick<Bet, 'groupParlay'>) =>
  !!groupParlay && waitingGroups().includes(groupParlay.id);

/** the feed without news of my own bets I have not seen the end of */
export function shownFeed(): FeedItem[] | null {
  const waiting = unseenResults().map((bet) => bet.id);
  const isHeld = isMySeasonHeld();
  const isOnMyTicket = ({betId, text}: FeedItem) => {
    const bet = hub.otherBets?.find((one) => one.id === betId);
    // of a week gone by the others' bets are not here: any group parlay's news waits
    return bet ? isOnMyWaitingTicket(bet) : text.includes('group parlay') && waitingGroups().length > 0;
  };
  // a place taken or a week won tells what its bets did; the daily card holds no bets, and its games' scores show anyway
  const isSpoiler = (item: FeedItem) =>
    !['sharedBet', 'cleanCard', 'bestEye'].includes(item.kind) &&
    (item.betId ? waiting.includes(item.betId) || isOnMyTicket(item) : isHeld && item.memberId === hub.memberId);
  return hub.feed && hub.feed.filter((item) => !isSpoiler(item));
}

export function markSeen(betId: string) {
  if (!seen.value.ids.includes(betId)) seen.value.ids = [...seen.value.ids, betId].slice(-REMEMBERED);
}
