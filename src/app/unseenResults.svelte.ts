/* Bets settled since the person last looked: `unseenResults()` is the queue to reveal, the losses and pushes first
   (quick and honest), then the wins from the smallest to the biggest, which comes last. `markSeen(betId)` as each one
   is shown; `markAllSeen()` to skip. Seen marks follow the account. */
import {untrack} from 'svelte';
import {persisted} from '../kit/persisted.svelte.ts';
import {loadSaved, storageKey} from '../kit/storage.ts';
import type {Bet} from '../model/types.ts';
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

export function unseenResults(): Bet[] {
  return (hub.myBets ?? [])
    .filter(
      (bet) =>
        SETTLED.includes(bet.status) && (bet.settledAt ?? 0) > seen.value.since && !seen.value.ids.includes(bet.id),
    )
    .sort((a, b) => wonChips(a) - wonChips(b) || a.stake - b.stake || (a.settledAt ?? 0) - (b.settledAt ?? 0));
}

export function markSeen(betId: string) {
  if (!seen.value.ids.includes(betId)) seen.value.ids = [...seen.value.ids, betId].slice(-REMEMBERED);
}

export const markAllSeen = () => unseenResults().forEach((bet) => markSeen(bet.id));
