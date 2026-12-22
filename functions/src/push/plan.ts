/* What a member is told now, on which device, and when to look again. Pure: queue.ts reads, writes and sends.

   How a bet ended must not show in when or whether it is told either. A parlay is lost with its first losing leg but won
   only with its last, so a settled bet counts once every one of its legs is graded, and until then its games hold the
   others up exactly as those of a bet still riding do. */
import type {PushMessage} from '../../../src/model/push.ts';
import {DAY, HOUR, MINUTE, NEVER, SECOND} from '../server.ts';
import type {StoredDevice} from './devices.ts';
import {newsMessage, resultsMessage, type News} from './messages.ts';
import {awakeAt, quietStartsAt} from './quietHours.ts';

/** besides changed odds */
export const MOST_A_DAY = 3;
/** results wait for games that start this soon; later ones are another batch */
const SOON = 2 * HOUR;
/** a game this long after its start, still not graded, holds nothing up any more */
const OVERDUE = 12 * HOUR;
/** a week and what follows it: until then an unwatched result still holds the bracket back */
const KEPT = 9 * DAY;
const LONGEST_TTL = 12 * HOUR;

export interface QueuedResult {
  at: number;
  /** the starts of its games that are not graded yet */
  openStartsAt: number[];
  isPractice: boolean;
}
export type QueuedNews = News & {at: number; until: number};
/** pushQueue/{memberId} */
export interface PushQueue {
  memberId: string;
  /** when to look at it next; 0: something has happened */
  lookAt: number;
  /** by bet id */
  results?: Record<string, QueuedResult>;
  news?: Record<string, QueuedNews>;
  /** what each device has been told, and when. Written before anything is sent, so nothing is ever sent twice. */
  devices?: Record<string, {told: string[]; sentAt: number[]}>;
}
/** which results the member has watched, as their phone last said; null when it never has */
export type Watched = {since: number; ids: string[]} | null;

export interface Situation {
  devices: readonly StoredDevice[];
  /** the starts of the ungraded games under the member's unsettled bets */
  ridingStartsAt: readonly number[];
  /** a live bet is in its hold */
  isHoldRunning: boolean;
  watched: Watched;
  now: number;
}
export interface PlannedSend {
  deviceId: string;
  message: PushMessage;
  /** seconds */
  ttl: number;
}

/** the earliest this device may be disturbed */
function freeAt({timeZone}: StoredDevice, sentAt: readonly number[], now: number): number {
  const third = sentAt.toSorted((a, b) => b - a)[MOST_A_DAY - 1];
  return awakeAt(third === undefined ? now : Math.max(now, third + DAY), timeZone);
}

export function planSends(
  queue: PushQueue,
  {devices, ridingStartsAt, isHoldRunning, watched, now}: Situation,
): {sends: PlannedSend[]; next: PushQueue} {
  const isWatched = (betId: string, {at}: QueuedResult) =>
    !!watched && (watched.ids.includes(betId) || at <= watched.since);
  const results = Object.entries(queue.results ?? {}).filter(
    ([betId, result]) => result.at > now - KEPT && !isWatched(betId, result),
  );
  const news = Object.entries(queue.news ?? {}).filter(([, {until}]) => until > now - DAY);
  const complete = results.filter(([, {openStartsAt}]) => !openStartsAt.length);
  const counting = results.filter(([, {isPractice}]) => !isPractice);

  const startsAt = [...ridingStartsAt, ...counting.flatMap(([, result]) => result.openStartsAt)];
  const isInPlay = startsAt.some((at) => at <= now + SOON && at > now - OVERDUE);
  const isWaiting = isHoldRunning || isInPlay;
  const isHeld = counting.length > 0;

  let lookAt = NEVER;
  const sends: PlannedSend[] = [];
  const kept: NonNullable<PushQueue['devices']> = {};
  const known = new Set([...results, ...news].map(([id]) => id));
  for (const device of devices) {
    const {deviceId, choices, addedAt, timeZone} = device;
    const own = queue.devices?.[deviceId] ?? {told: [], sentAt: []};
    const told = own.told.filter((id) => known.has(id));
    const sentAt = own.sentAt.filter((at) => at > now - DAY);
    kept[deviceId] = {told, sentAt};
    const isNew = ([id, {at}]: [string, {at: number}]) => at >= addedAt && !told.includes(id);
    const newResults = complete.filter((one) => isNew(one) && !one[1].isPractice);
    const freshNews = news.filter((one) => isNew(one) && one[1].until > now);
    // the games' own grading brings the next look; this one is for whatever never comes
    if (newResults.length && isWaiting) lookAt = Math.min(lookAt, now + (isHoldRunning ? 3 * MINUTE : 3 * HOUR));
    const ready = isWaiting ? [] : newResults;
    if (!ready.length && !freshNews.length) continue;
    const at = freeAt(device, sentAt, now);
    if (at > now) {
      lookAt = Math.min(lookAt, at);
      continue;
    }
    // whatever this device does not want counts as told: turning a kind on later brings nothing old
    const toTell = [...(ready.length ? complete : []), ...freshNews].map(([id]) => id);
    told.push(...toTell.filter((id) => !told.includes(id)));
    const along =
      freshNews
        .filter(([, {kind}]) => choices[kind])
        .sort(([, a], [, b]) => b.at - a.at)
        .map(([, one]) => newsMessage(one, isHeld))
        .find((message) => message !== null) ?? null;
    const isTelling = ready.length > 0 && choices.results;
    // what the phone calls unwatched, when it has said; else only what is new
    const message = isTelling
      ? resultsMessage(watched ? complete.length : ready.length, along, watched ? complete.length : undefined)
      : along;
    if (!message) continue;
    sentAt.push(now);
    // a phone that is off until after 23:00 is not to light up in the night
    const ttl = Math.floor(Math.min(quietStartsAt(now, timeZone) - now, LONGEST_TTL) / SECOND);
    sends.push({deviceId, message, ttl});
  }
  const next = {
    memberId: queue.memberId,
    lookAt,
    results: Object.fromEntries(results),
    news: Object.fromEntries(news),
    devices: kept,
  };
  return {sends, next};
}
