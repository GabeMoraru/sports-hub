/* Notifications on this device: whether they are possible here, the person's permission, and the address a server sends
   them to. What iOS asks for (16.4 and up): the app opened from its Home Screen icon, and `askPermission` called right in a
   tap. It asks a person once: after a no, only the iPhone's Settings change it. An address can lapse without a word
   (pushsubscriptionchange never comes on an iPhone), so `subscribeHere` runs again at each launch. */
import {isAppleTouchDevice, isHomeScreenApp} from './platform.ts';

/** `ready`: can be asked for. `notOnHomeScreen`: an iPhone's browser, where only the Home Screen app gets any. `tooOld`: an
    iPhone before iOS 16.4. `unsupported`: this browser has none. */
export type PushSupport = 'ready' | 'notOnHomeScreen' | 'tooOld' | 'unsupported';

export interface PushAddress {
  endpoint: string;
  keys: {p256dh: string; auth: string};
}

/** what the app needs from the device; a sample puts a made-up one in its place */
export interface PushHere {
  support(): PushSupport;
  permission(): NotificationPermission;
  /** Call it first thing in a tap, before any await: the browser asks only then. */
  askPermission(): Promise<NotificationPermission>;
  /** this device's address for `publicKey` (base64url): the one it has, or a new one when that is gone, out of date or was
      made for another key */
  subscribeHere(publicKey: string): Promise<PushAddress>;
  /** the address stops working at once, also offline */
  unsubscribeHere(): Promise<void>;
}

const WORKER_WAIT_MS = 10_000;
/** a worker that never comes (none registered) must not hold a button for ever */
const readyWorker = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('No service worker: notifications cannot arrive')), WORKER_WAIT_MS),
    ),
  ]);

const bytesOf = (base64Url: string) =>
  Uint8Array.from(atob(base64Url.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));
function isSameKey(used: ArrayBuffer | null | undefined, wanted: Uint8Array) {
  // a browser that does not say: taken as the same
  if (!used) return true;
  const bytes = new Uint8Array(used);
  return bytes.length === wanted.length && bytes.every((byte, index) => byte === wanted[index]);
}

export const devicePush: PushHere = {
  support() {
    const isAble = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (isAppleTouchDevice()) return !isHomeScreenApp() ? 'notOnHomeScreen' : isAble ? 'ready' : 'tooOld';
    return isAble ? 'ready' : 'unsupported';
  },
  permission: () => ('Notification' in window ? Notification.permission : 'default'),
  askPermission: () => Notification.requestPermission(),
  async subscribeHere(publicKey) {
    const {pushManager} = await readyWorker();
    const applicationServerKey = bytesOf(publicKey);
    let subscription = await pushManager.getSubscription();
    const isOver = !!subscription?.expirationTime && subscription.expirationTime <= Date.now();
    if (subscription && (isOver || !isSameKey(subscription.options?.applicationServerKey, applicationServerKey))) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await pushManager.subscribe({userVisibleOnly: true, applicationServerKey});
    const {endpoint, keys} = subscription.toJSON();
    if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('A push subscription without its address or keys');
    return {endpoint, keys: {p256dh: keys.p256dh, auth: keys.auth}};
  },
  async unsubscribeHere() {
    if (!('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager?.getSubscription())?.unsubscribe();
  },
};

/** takes notifications that lead to these places off the phone: they have been seen here (public/sw.js) */
export async function closeNotifications(places: string[]) {
  if (!('serviceWorker' in navigator)) return;
  (await navigator.serviceWorker.getRegistration())?.active?.postMessage({closeNotifications: places});
}
/** The number on the app's icon, where it may show; 0 takes it off. From the page: the phone may have set it itself. */
export async function setIconBadge(count: number) {
  try {
    await (count ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.());
  } catch {}
}
