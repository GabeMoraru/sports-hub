/* The recap of a week that has gone final. `recapWaiting()`: the newest one, offered by Home once, in the first days of
   the week after it, and never before its own results are watched. `recapOf()`: any week of the season again, from
   Profile. A recap lives in history/{memberId}, so Home reads that one document only while one may be waiting:
   `$effect(watchForRecap)`. */
import {persisted} from '../kit/persisted.svelte.ts';
import type {SeasonWeek} from '../model/honours.ts';
import {newestRecap, type KeptRecap} from '../model/keptRecap.ts';
import {serverNow} from './clock.svelte.ts';
import {hub, memberById, showHistory} from './hub.svelte.ts';
import {isMySeasonHeld} from './unseenResults.svelte.ts';

/** by then the talk is about the new week; the recap stays in Profile */
export const OFFERED_FOR_MS = 3 * 24 * 60 * 60 * 1000;

/** the week that was new when I last opened a recap from Home, or that had none to offer */
export const recapOffered = persisted('recapSeen', 1, (saved) => {
  const {weekId} = (saved ?? {}) as {weekId?: unknown};
  return {weekId: typeof weekId === 'string' ? weekId : ''};
});

function mayBeWaiting(): boolean {
  const {week, memberId, isOffline} = hub;
  if (!week || !memberId || isOffline || recapOffered.value.weekId === week.id) return false;
  return serverNow() - week.opensAt < OFFERED_FOR_MS && !isMySeasonHeld();
}

/** holds my history while a recap may be in it */
export function watchForRecap(): (() => void) | undefined {
  return mayBeWaiting() && hub.memberId ? showHistory(hub.memberId) : undefined;
}

/** the recap to offer on Home, or null */
export function recapWaiting(): KeptRecap | null {
  const {week, memberId} = hub;
  const history = memberId ? hub.history[memberId] : null;
  return week && history && mayBeWaiting() ? newestRecap(history.seasons, week.seasonId) : null;
}
/** there may be one to offer, and my history has not come yet */
export const isRecapLoading = () => mayBeWaiting() && hub.history[hub.memberId ?? ''] === undefined;
export function markRecapSeen() {
  if (hub.week) recapOffered.value = {weekId: hub.week.id};
}

/** hold `showHistory(me)` while it shows. Undefined: still loading; null: there is none */
export function recapOf(seasonId: string, number: number): KeptRecap | null | undefined {
  const history = hub.memberId ? hub.history[hub.memberId] : null;
  if (history === undefined) return hub.isOffline ? null : undefined;
  const recap = history?.seasons[seasonId]?.weeks[number]?.recap;
  return recap ? {seasonId, number, recap} : null;
}

/** the weeks of this season with a recap to open: not one whose results I have yet to watch */
export function weeksWithRecap(weeks: readonly SeasonWeek[]): number[] {
  const seasonId = hub.week?.seasonId;
  if (!seasonId) return [];
  return weeks.filter(({number, isHeld}) => !isHeld && recapOf(seasonId, number)).map(({number}) => number);
}

/** a member in a sentence; one who has left has no name any more */
export const nameInRecap = (memberId: string) =>
  memberId === hub.memberId ? 'You' : (memberById(memberId)?.username ?? 'someone who left');
