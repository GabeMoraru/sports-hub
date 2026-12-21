/* Puts the last copy into the store at launch, and keeps it current while the store is live. */
import {afterPaced} from '../kit/pace.svelte.ts';
import {KEPT_BETS, KEPT_FEED, lastSeen} from './lastSeen.svelte.ts';
import {emptyClub} from './clubState.ts';
import type {ClubState} from './clubState.ts';

const SAVE_AFTER_MS = 2000;

export function restoreCopy(club: ClubState) {
  const copy = lastSeen.value.copy;
  if (!copy) return;
  Object.assign(club, {
    status: 'ready',
    isStale: true,
    updatedAt: copy.savedAt,
    memberId: copy.memberId,
    members: copy.members,
    week: copy.week,
    chips: copy.chips,
    myBets: copy.myBets,
    games: Object.fromEntries(copy.games.map((game) => [game.id, game])),
    standings: copy.standings,
    rivalries: copy.rivalries,
    feed: copy.feed,
  } satisfies Partial<ClubState>);
}

export function forgetCopy(club: ClubState) {
  lastSeen.value = {copy: null};
  Object.assign(club, emptyClub());
}

export function keepCopy(club: ClubState) {
  let written = '';
  let cancel = () => {};
  $effect.root(() => {
    $effect(() => {
      if (club.status === 'signedOut' || club.status === 'waiting') return void (lastSeen.value = {copy: null});
      if (club.status !== 'ready' || club.isStale || !club.members || !club.myBets) return;
      const myBets = club.myBets.slice(0, KEPT_BETS);
      const gameIds = new Set(myBets.flatMap((bet) => bet.legs.map((leg) => leg.gameId)));
      const copy = $state.snapshot({
        memberId: club.memberId!,
        members: club.members,
        week: club.week ?? null,
        chips: club.chips,
        myBets,
        games: [...gameIds].flatMap((id) => club.games[id] ?? []),
        standings: club.standings ?? [],
        rivalries: club.rivalries ?? [],
        feed: (club.feed ?? []).slice(0, KEPT_FEED),
      });
      const now = JSON.stringify(copy);
      if (now === written) return;
      cancel();
      // live scores move often: one write per quiet moment, not one per tick
      cancel = afterPaced(SAVE_AFTER_MS, () => {
        written = now;
        lastSeen.value = {copy: {savedAt: Date.now(), ...copy}};
      });
    });
  });
}
