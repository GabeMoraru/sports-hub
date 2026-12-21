/* Puts the last copy into the store at launch, and keeps it current while the store is live. */
import {untrack} from 'svelte';
import {afterPaced} from '../kit/pace.svelte.ts';
import {serverNow} from './clock.svelte.ts';
import {KEPT_BETS, KEPT_FEED, lastSeen} from './lastSeen.svelte.ts';
import {emptyHub} from './hubState.ts';
import type {HubState} from './hubState.ts';

const SAVE_AFTER_MS = 2000;

export function restoreCopy(hub: HubState) {
  const copy = lastSeen.value.copy;
  if (!copy) return;
  Object.assign(hub, {
    status: 'ready',
    isStale: true,
    memberId: copy.memberId,
    members: copy.members,
    week: copy.week,
    chips: copy.chips,
    myBets: copy.myBets,
    games: Object.fromEntries(copy.games.map((game) => [game.id, game])),
    standings: copy.standings,
    headToHead: copy.headToHead,
    feed: copy.feed,
  } satisfies Partial<HubState>);
}

export function forgetCopy(hub: HubState) {
  lastSeen.value = {copy: null};
  Object.assign(hub, emptyHub());
}

export function keepCopy(hub: HubState) {
  let written = '';
  let cancel = () => {};
  $effect.root(() => {
    $effect(() => {
      if (hub.status === 'signedOut' || hub.status === 'choosingUsername') {
        // only when there is one: an empty write would sync before the person has a profile to sync into
        if (untrack(() => lastSeen.value.copy)) lastSeen.value = {copy: null};
        return;
      }
      if (hub.status !== 'ready' || hub.isStale || !hub.members || !hub.myBets) return;
      const myBets = hub.myBets.slice(0, KEPT_BETS);
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- scratch to drop repeats, never state
      const gameIds = [...new Set(myBets.flatMap((bet) => bet.legs.map((leg) => leg.gameId)))].sort();
      const copy = $state.snapshot({
        memberId: hub.memberId!,
        members: hub.members,
        week: hub.week ?? null,
        chips: hub.chips,
        myBets,
        games: gameIds.flatMap((id) => hub.games[id] ?? []),
        standings: hub.standings ?? [],
        headToHead: hub.headToHead ?? [],
        feed: (hub.feed ?? []).slice(0, KEPT_FEED),
      });
      const now = JSON.stringify(copy);
      if (now === written) return;
      cancel();
      // live scores move often: one write per quiet moment, not one per tick
      cancel = afterPaced(SAVE_AFTER_MS, () => {
        written = now;
        lastSeen.value = {copy: {savedAt: serverNow(), ...copy}};
      });
    });
  });
}
