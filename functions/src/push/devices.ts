/* pushDevices/{memberId}/devices/{deviceId}: where a member's notifications go. No rule opens it to anyone: whoever has
   an endpoint and its keys can write to that phone. */
import {createECDH} from 'node:crypto';
import type {DocumentSnapshot} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/https';
import {PUSH_KINDS, type PushChoices, type PushDevice} from '../../../src/model/push.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {DAY, isDocumentId, MINUTE, SECOND, type Server} from '../server.ts';
import {TEST_MESSAGE} from './messages.ts';
import {isTimeZone} from './quietHours.ts';
import {isPushEndpoint, isSendingStopped, sendTo, type Push} from './sender.ts';

const MOST_DEVICES = 5;
/** an unchanged device is written again this often, so that the oldest is the one longest away */
const RENEWED_EVERY = 7 * DAY;

export interface StoredDevice extends PushDevice {
  memberId: string;
  /** nothing from before this is sent to it */
  addedAt: number;
  seenAt: number;
}
/** a stored device and the copy it was read from */
export interface FoundDevice {
  device: StoredDevice;
  snapshot: DocumentSnapshot;
}

export const devicesOf = (server: Server, memberId: string) =>
  server.firestore.collection(`pushDevices/${memberId}/devices`);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function isPublicKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[\w-]{87}$/.test(value)) return false;
  try {
    // refuses what is not a point on the curve
    const curve = createECDH('prime256v1');
    curve.generateKeys();
    curve.computeSecret(Buffer.from(value, 'base64url'));
    return true;
  } catch {
    return false;
  }
}

const isDeviceId = (value: unknown): value is string => isDocumentId(value) && value.length >= 8 && value.length <= 64;
function readDeviceId(input: unknown): string {
  const deviceId = isRecord(input) ? input.deviceId : null;
  if (!isDeviceId(deviceId)) throw badRequest('deviceId is missing');
  return deviceId;
}

export function readDevice(input: unknown): PushDevice {
  const deviceId = readDeviceId(input);
  const {endpoint, keys, choices, timeZone} = input as Record<string, unknown>;
  if (!isPushEndpoint(endpoint)) throw badRequest('endpoint is not a push service');
  if (!isRecord(keys) || !isPublicKey(keys.p256dh)) throw badRequest('keys.p256dh is not a key');
  if (typeof keys.auth !== 'string' || !/^[\w-]{22}$/.test(keys.auth)) throw badRequest('keys.auth is not a secret');
  if (!isRecord(choices) || PUSH_KINDS.some((kind) => typeof choices[kind] !== 'boolean'))
    throw badRequest('choices says yes or no to every kind');
  if (!isTimeZone(timeZone)) throw badRequest('timeZone is not a time zone');
  return {
    deviceId,
    endpoint,
    keys: {p256dh: keys.p256dh, auth: keys.auth},
    choices: Object.fromEntries(PUSH_KINDS.map((kind) => [kind, choices[kind] === true])) as PushChoices,
    timeZone,
  };
}

const requirePush = ({push}: Server): Push => {
  if (!push) throw new HttpsError('failed-precondition', 'The server does not send notifications');
  return push;
};

const isSameDevice = (a: PushDevice, b: PushDevice) =>
  a.endpoint === b.endpoint &&
  a.keys.p256dh === b.keys.p256dh &&
  a.keys.auth === b.keys.auth &&
  a.timeZone === b.timeZone &&
  PUSH_KINDS.every((kind) => a.choices[kind] === b.choices[kind]);

export async function savePushDevice(server: Server, memberId: string, input: unknown): Promise<object> {
  requirePush(server);
  const device = readDevice(input);
  const own = devicesOf(server, memberId);
  const reference = own.doc(device.deviceId);
  // sent at every launch: nearly always one read and no more
  const known = (await reference.get()).data() as StoredDevice | undefined;
  if (known && isSameDevice(known, device) && server.now() - known.seenAt < RENEWED_EVERY) return {};
  await server.firestore.runTransaction(async (transaction) => {
    const [member, mine, holders] = await Promise.all([
      transaction.get(server.firestore.doc('members/' + memberId)),
      transaction.get(own),
      // the same browser under another sign-in, or another id
      transaction.get(server.firestore.collectionGroup('devices').where('endpoint', '==', device.endpoint)),
    ]);
    if (!member.exists) throw new Refusal('notAMember');
    const now = server.now();
    const old = mine.docs.find(({id}) => id === device.deviceId)?.data() as StoredDevice | undefined;
    const isElsewhere = ({ref}: DocumentSnapshot) => ref.path !== reference.path;
    const gone = new Map(holders.docs.filter(isElsewhere).map(({ref}) => [ref.path, ref]));
    const others = mine.docs
      .filter((found) => isElsewhere(found) && !gone.has(found.ref.path))
      .sort((a, b) => (b.get('seenAt') as number) - (a.get('seenAt') as number));
    for (const {ref} of others.slice(MOST_DEVICES - 1)) gone.set(ref.path, ref);
    for (const ref of gone.values()) transaction.delete(ref);
    const stored: StoredDevice = {...device, memberId, addedAt: old?.addedAt ?? now, seenAt: now};
    transaction.set(reference, stored);
  });
  return {};
}

export async function removePushDevice(server: Server, memberId: string, input: unknown): Promise<object> {
  await devicesOf(server, memberId).doc(readDeviceId(input)).delete();
  return {};
}

export async function readDevices(server: Server, memberId: string): Promise<FoundDevice[]> {
  const {docs} = await devicesOf(server, memberId).get();
  return docs.map((snapshot) => ({device: snapshot.data() as StoredDevice, snapshot}));
}

/** its browser has let go of it. A device saved again meanwhile stays. */
export async function forgetDevice({snapshot}: Pick<FoundDevice, 'snapshot'>): Promise<void> {
  const FAILED_PRECONDITION = 9;
  const NOT_FOUND = 5;
  await snapshot.ref.delete({lastUpdateTime: snapshot.updateTime}).catch((error: {code?: number}) => {
    if (error.code !== FAILED_PRECONDITION && error.code !== NOT_FOUND) throw error;
  });
}

export async function sendTestPush(server: Server, memberId: string, input: unknown): Promise<object> {
  const push = requirePush(server);
  const snapshot = await devicesOf(server, memberId).doc(readDeviceId(input)).get();
  if (!snapshot.exists) throw new HttpsError('not-found', 'No such device');
  if (await isSendingStopped(server, push)) throw new HttpsError('unavailable', 'Nothing is sent right now');
  const device = snapshot.data() as StoredDevice;
  const outcome = await sendTo(server, push, device, TEST_MESSAGE, {ttl: (5 * MINUTE) / SECOND, urgency: 'high'});
  if (outcome === 'gone') {
    await forgetDevice({snapshot});
    throw new HttpsError('not-found', 'The browser has let go of this device');
  }
  if (outcome === 'failed') throw new HttpsError('unavailable', 'The push service did not take it');
  return {};
}
