/* This device's notifications: turning them on and off, which kinds, and keeping the server's copy of its address right.
   What it remembers stays on the device and never syncs: another phone of the same member is another device. Signing out
   or changing account ends the address on the device itself, so nothing reaches the next person even when the server could
   not be told. */
import {untrack} from 'svelte';
import {onBeforeSignOut} from '../../kit/backend/cloud.svelte.ts';
import {errorCode} from '../../kit/errors.ts';
import {isAppleTouchDevice} from '../../kit/platform.ts';
import type {PushHere} from '../../kit/push.ts';
import {loadSaved, save, storageKey} from '../../kit/storage.ts';
import {ALL_PUSH_KINDS, PUSH_KINDS} from '../../model/push.ts';
import type {PushChoices, PushKind} from '../../model/push.ts';
import {CallError, hub, loadedSource} from '../hub.svelte.ts';
import {notifications, notificationsState} from '../notifications.svelte.ts';

const DEVICE_KEY = storageKey('pushDevice', 1);
/** an app left open for days renews its address when it comes back */
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

interface SavedDevice {
  deviceId: string;
  /** who turned them on here */
  memberId: string | null;
  choices: PushChoices;
  /** the line after a bet has been shown, or the phone's own question answered */
  wasOffered: boolean;
}
function readDevice(): SavedDevice {
  const {deviceId, memberId, choices, wasOffered} = loadSaved<Partial<SavedDevice>>(DEVICE_KEY) ?? {};
  return {
    deviceId: typeof deviceId === 'string' && deviceId ? deviceId : crypto.randomUUID(),
    memberId: typeof memberId === 'string' ? memberId : null,
    choices: Object.fromEntries(
      PUSH_KINDS.map((kind) => [kind, typeof choices?.[kind] === 'boolean' ? choices[kind] : ALL_PUSH_KINDS[kind]]),
    ) as PushChoices,
    wasOffered: wasOffered === true,
  };
}
let device = readDevice();
let here: PushHere;
let renewedAt = 0;

function keepDevice(change: Partial<SavedDevice>) {
  device = {...device, ...change};
  save(DEVICE_KEY, device);
  notifications.memberId = device.memberId;
}

let turn = Promise.resolve<unknown>(undefined);
/** one change of the address at a time */
function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
  const result = turn.then(work);
  turn = result.catch(() => {});
  return result;
}

/** gives the server this device's address as it is now, a new one when the old has lapsed */
async function register(publicKey: string, choices: PushChoices) {
  const {memberId} = hub;
  if (!memberId) throw new CallError('notAMember');
  const address = await here.subscribeHere(publicKey);
  const {timeZone} = Intl.DateTimeFormat().resolvedOptions();
  await (await loadedSource()).savePushDevice({deviceId: device.deviceId, ...address, choices, timeZone});
  // someone else by now, who has not asked for any
  if (hub.memberId !== memberId) return here.unsubscribeHere();
  renewedAt = Date.now();
  keepDevice({memberId, choices, wasOffered: true});
}

const serverCode = (error: CallError) => errorCode(error.cause).replace('functions/', '');
/** why the server or the push service said no, and what to do about it */
function whyNot(error: unknown): string {
  if (!(error instanceof CallError)) return 'Something went wrong. Try again.';
  const code = serverCode(error);
  const phone = isAppleTouchDevice() ? 'iPhone' : 'device';
  if (code === 'failed-precondition')
    return `Sports Hub isn’t sending notifications right now. Your ${phone} is fine: try again later.`;
  if (code === 'not-found') return `This ${phone} isn’t signed up any more. Turn notifications off and on again.`;
  if (code === 'unavailable' && navigator.onLine)
    return 'The service that delivers notifications didn’t answer. Try again in a minute.';
  if (error.code === 'offline') return 'No connection. Try again once you’re back online.';
  return error.code === 'tooManyRequests' ? 'Too many tries. Wait a minute.' : 'Something went wrong. Try again.';
}
const isUnknownThere = (error: unknown) => error instanceof CallError && serverCode(error) === 'not-found';

/** Call it first thing in the tap: the phone asks its own question only then. */
export async function turnOnNotifications() {
  const {publicKey, step} = notifications;
  if (step || !publicKey) return;
  notifications.problem = '';
  notifications.step = 'question';
  try {
    const answer = await here.askPermission();
    notifications.permission = answer;
    if (answer === 'default') notifications.problem = 'You closed the question. Try again when you’re ready.';
    else keepDevice({wasOffered: true});
    if (answer !== 'granted') return;
    notifications.step = 'saving';
    await inTurn(() => register(publicKey, {...notifications.choices}));
  } catch (error) {
    console.warn('Could not turn on notifications', error);
    notifications.problem = `Couldn’t turn on notifications. ${whyNot(error)}`;
  } finally {
    notifications.step = null;
  }
}

export async function turnOffNotifications() {
  notifications.problem = '';
  notifications.test = 'idle';
  keepDevice({memberId: null});
  await inTurn(stopHere);
}
/** Ends the address on this device, which alone is enough, and tells the server. */
async function stopHere() {
  const results = await Promise.allSettled([
    here.unsubscribeHere(),
    loadedSource().then((source) => source.removePushDevice(device.deviceId)),
  ]);
  for (const result of results)
    if (result.status === 'rejected') console.warn('Could not stop notifications everywhere', result.reason);
}

export async function choosePushKind(kind: PushKind, isOn: boolean) {
  const {publicKey} = notifications;
  if (!publicKey) return;
  notifications.problem = '';
  notifications.choices[kind] = isOn;
  try {
    await inTurn(() => register(publicKey, {...notifications.choices}));
  } catch (error) {
    // back to what the server has
    notifications.choices = {...device.choices};
    notifications.problem = `Couldn’t save that. ${whyNot(error)}`;
  }
}

export async function sendTestNotification() {
  const {publicKey, test} = notifications;
  if (test === 'sending' || !publicKey) return;
  notifications.problem = '';
  notifications.test = 'sending';
  const send = async () => (await loadedSource()).sendTestPush(device.deviceId);
  try {
    await send().catch(async (error: unknown) => {
      if (!isUnknownThere(error)) throw error;
      // the address had lapsed: a new one, and once more
      await inTurn(async () => {
        await here.unsubscribeHere();
        await register(publicKey, {...device.choices});
      });
      await send();
    });
    notifications.test = 'sent';
  } catch (error) {
    notifications.test = 'idle';
    notifications.problem = `Couldn’t send a test. ${whyNot(error)}`;
  }
}

/** the line after a bet is on screen: this was its one time */
export function offerShown() {
  notifications.offer = 'showing';
  keepDevice({wasOffered: true});
}
export const endOffer = () => void (notifications.offer = 'over');

async function renew() {
  const {publicKey} = notifications;
  if (!publicKey || notificationsState() !== 'on' || Date.now() - renewedAt < RENEW_AFTER_MS) return;
  // now, not once it worked: a refusal waits for the next launch
  renewedAt = Date.now();
  await inTurn(() => register(publicKey, {...device.choices})).catch((error: unknown) =>
    console.warn('Could not renew this device’s notifications', error),
  );
}

/** somebody else, or nobody: what is sent to the last person must not show here */
function followMember() {
  const {status, memberId} = hub;
  if (status === 'loading') return;
  untrack(() => {
    if (status === 'ready' && device.memberId === memberId) return;
    if (status === 'ready' && device.memberId) {
      keepDevice({memberId: null, choices: {...ALL_PUSH_KINDS}});
      notifications.choices = {...ALL_PUSH_KINDS};
    }
    inTurn(async () => {
      // turned on meanwhile
      if (hub.status !== 'ready' || device.memberId !== hub.memberId) await here.unsubscribeHere();
    }).catch((error: unknown) => console.warn('Could not end the last person’s notifications', error));
  });
}

/** Follows who is signed in and what the phone allows. `push`: the device, or the sample's made-up one. */
export function followDevice(push: PushHere) {
  here = push;
  Object.assign(notifications, {
    support: here.support(),
    permission: here.permission(),
    memberId: device.memberId,
    choices: {...device.choices},
    offer: device.wasOffered ? 'over' : 'waiting',
  });
  $effect.root(() => {
    // the server's key, and with it whether it sends at all
    $effect(() => {
      if (hub.status !== 'ready') return;
      let stop = () => {};
      let isOver = false;
      loadedSource().then(
        (source) => {
          if (!isOver) stop = source.watchPushKey((key) => (notifications.publicKey = key));
        },
        () => {},
      );
      return () => {
        isOver = true;
        stop();
      };
    });
    $effect(followMember);
    $effect(() => {
      if (notifications.publicKey && notificationsState() === 'on') untrack(() => void renew());
    });
  });
  // changed in the phone's settings while the app was away
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    notifications.permission = here.permission();
    void renew();
  });
  // who turned them on is kept until the sign-out has gone through: refused, the next launch renews
  onBeforeSignOut(() => inTurn(async () => device.memberId && (await stopHere())));
}
