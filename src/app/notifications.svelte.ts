/* NOTIFICATIONS, as far as every screen knows: small, in the first chunk. What acts on it is in push/, which main.ts loads
   once the app is up; screens reach that through a lazy sheet or part. Read `notificationsState()`:
     unknown          not known yet: say nothing
     notYet           the server sends none yet: not offered
     off, asking, on  `asking` from the tap until the server knows this device (`step` says how far)
     blocked          the person said no, or turned them off in the phone's settings: only those change it
     notOnHomeScreen, tooOld, unsupported   not on this device as it is (kit/push.ts PushSupport)
     offline          could be turned on, with a connection */
import type {PushSupport} from '../kit/push.ts';
import {loadSaved, save, storageKey} from '../kit/storage.ts';
import {ALL_PUSH_KINDS, pathFromAddress} from '../model/push.ts';
import type {PushPath} from '../model/push.ts';
import {hub} from './hub.svelte.ts';
import type {Tab} from './navigation.ts';
import {isNewsWaiting} from './news.ts';

export type NotificationsState =
  'unknown' | 'notYet' | 'off' | 'asking' | 'on' | 'blocked' | 'offline' | Exclude<PushSupport, 'ready'>;

export const notifications = $state({
  support: null as PushSupport | null,
  permission: 'default' as NotificationPermission,
  /** null: the server has none, so it does not send yet; undefined: not heard */
  publicKey: undefined as string | null | undefined,
  /** whose notifications this device gets; null: nobody's */
  memberId: null as string | null,
  choices: {...ALL_PUSH_KINDS},
  step: null as 'question' | 'saving' | null,
  /** what went wrong, said beside the button it is about */
  problem: '',
  test: 'idle' as 'idle' | 'sending' | 'sent',
  /** the one line after a bet that offers them: once, then never again on this device */
  offer: 'over' as 'waiting' | 'showing' | 'over',
  /** where a tapped notification leads, until it has got there (push/arrive.svelte.ts) */
  asked: null as PushPath['screen'] | null,
  /** the page was loaded for it: on an iPhone a tap does that even over an open app */
  isLoadedForAsked: false,
  /** what a tapped notification was about is over: said at the top of that tab until it is left */
  note: null as {tab: Tab; text: string} | null,
});

export function notificationsState(): NotificationsState {
  const {support, permission, publicKey, memberId, step} = notifications;
  if (!support) return 'unknown';
  if (publicKey === null) return 'notYet';
  if (support !== 'ready') return support;
  if (permission === 'denied') return 'blocked';
  if (step) return 'asking';
  if (permission === 'granted' && memberId && memberId === hub.memberId) return 'on';
  if (hub.isOffline) return 'offline';
  return publicKey === undefined ? 'unknown' : 'off';
}

/** the line after a bet: while they are off and nothing waits to be watched (a later bet will do as well), and until it is left once they were turned on from it */
export function isOfferingNotifications(): boolean {
  const state = notificationsState();
  if (notifications.offer === 'waiting') return state === 'off' && isNewsWaiting() === false;
  return notifications.offer === 'showing' && ['off', 'asking', 'on', 'offline'].includes(state);
}

// ---- where a tap leads
const PLACE_KEY = storageKey('notificationPlace', 1);
/** asked for this long ago, it is no longer what anyone came for */
const PLACE_KEEP_MS = 3_600_000;

/** Kept until it is reached: a sign-in, or a reload onto a new build, may come first. */
export function askForPlace(place: PushPath['screen'] | null) {
  notifications.asked = place;
  save(PLACE_KEY, place && {place, at: Date.now()});
}
/** at launch, before anything can reload the page: takes the place out of the address, and hears the worker's */
export function hearNotifications() {
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- read once at launch
  const address = new URL(location.href);
  if (address.searchParams.has('open')) {
    const path = pathFromAddress(address.search);
    address.searchParams.delete('open');
    history.replaceState(history.state, '', address);
    if (path) askForPlace(path.screen);
    notifications.isLoadedForAsked = !!path;
  } else {
    const kept = loadSaved<{place?: unknown; at?: unknown}>(PLACE_KEY);
    if (kept && Date.now() - Number(kept.at) < PLACE_KEEP_MS)
      notifications.asked = pathFromAddress('?open=' + String(kept.place))?.screen ?? null;
  }
  navigator.serviceWorker?.addEventListener('message', (event) => {
    const place = (event.data as {openPlace?: unknown} | null)?.openPlace;
    const path = typeof place === 'string' ? pathFromAddress('?open=' + place) : null;
    if (path) askForPlace(path.screen);
  });
}
