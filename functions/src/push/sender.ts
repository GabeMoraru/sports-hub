/* Web Push to the browser's own push service (RFC 8030, 8291, 8292), no other service between. Facts from Apple's
   "Sending web push notifications in web apps and browsers" (December 2026): TTL is required and above zero, a topic has
   32 characters at most, the payload 4 KB, a signature is made no more than once an hour, 404 and 410 mean the device is
   gone, and every push has to show a notification or the permission is taken away. */
import {createHash} from 'node:crypto';
import config from '../../../app.config.ts';
import type {PushDevice, PushMessage} from '../../../src/model/push.ts';
import {HOUR, MINUTE, SECOND, serverNote, type Server} from '../server.ts';
import {keysFrom, type PushKeys} from './keys.ts';
import {payloadOf} from './messages.ts';

const TIMEOUT = 4 * SECOND;
const BEFORE_RETRY = SECOND;
/** the signature is good for 12 hours */
const SIGN_AGAIN_AFTER = 6 * HOUR;
/** billing linked again sooner than this would be cut again (BACKEND.md) */
const STOPPED_FOR = HOUR;

export interface Push {
  keys: PushKeys;
  fetch: typeof fetch;
  /** when the queue is to be looked at next (queue.ts); this instance's own memory */
  wakeAt: number;
  isKeyPublished: boolean;
  /** by push service */
  signatures: Map<string, {header: string; at: number}>;
  /** whether the spending breaker has cut the billing lately, as last read */
  stopped: {isStopped: boolean; readAt: number} | null;
  /** sends nobody waits for yet */
  underWay: Set<Promise<unknown>>;
}

/** undefined without a key: everything about notifications then does nothing */
export function createPush(secret: string | undefined, fetcher: typeof fetch): Push | undefined {
  const keys = keysFrom(secret);
  return keys
    ? {
        keys,
        fetch: fetcher,
        wakeAt: 0,
        isKeyPublished: false,
        signatures: new Map(),
        stopped: null,
        underWay: new Set(),
      }
    : undefined;
}

/** The push services browsers use, and nothing else: an endpoint comes from a phone, and the server would call it. */
const SERVICES = [
  // Safari
  /(^|\.)push\.apple\.com$/,
  // Chrome and what is made from it
  /^fcm\.googleapis\.com$/,
  // Firefox
  /(^|\.)push\.services\.mozilla\.com$/,
  // Edge
  /\.notify\.windows\.com$/,
];
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1500 || !URL.canParse(value)) return false;
  const {protocol, hostname, port, username, password, href} = new URL(value);
  // written the way it is read, so that what was checked is what is called
  if (protocol !== 'https:' || port || username || password || href !== value) return false;
  return SERVICES.some((service) => service.test(hostname));
}

/** After a kill switch has cut the billing, an instance that is still running sends nothing. */
export async function isSendingStopped(server: Server, push: Push): Promise<boolean> {
  const now = server.now();
  if (!push.stopped || now - push.stopped.readAt >= MINUTE) {
    const cutAt: unknown = (await serverNote(server, 'spending').get()).get('cutAt');
    push.stopped = {isStopped: typeof cutAt === 'number' && now - cutAt < STOPPED_FOR, readAt: now};
  }
  return push.stopped.isStopped;
}

export interface Delivery {
  /** seconds the push service may keep it for a phone that is off */
  ttl: number;
  urgency: 'normal' | 'high';
}
export type Outcome = 'sent' | 'gone' | 'failed';

async function requestFor(push: Push, {endpoint, keys}: PushDevice, message: PushMessage, {ttl, urgency}: Delivery) {
  // loaded with the first notification: most runs send none
  const {generateRequestDetails, getVapidHeaders} = await import('web-push');
  const {origin} = new URL(endpoint);
  let signature = push.signatures.get(origin);
  if (!signature || Date.now() - signature.at > SIGN_AGAIN_AFTER) {
    const {publicKey, privateKey} = push.keys;
    const {Authorization: header} = getVapidHeaders(origin, config.siteUrl, publicKey, privateKey, 'aes128gcm');
    signature = {header, at: Date.now()};
    push.signatures.set(origin, signature);
  }
  const {headers, body} = generateRequestDetails({endpoint, keys}, JSON.stringify(payloadOf(message)), {
    TTL: Math.max(1, Math.floor(ttl)),
    urgency,
    // one still waiting at the push service gives way to a newer one
    topic: createHash('sha256').update(message.tag).digest('base64url').slice(0, 32),
  });
  // fetch counts the length itself
  const {'Content-Length': _length, ...rest} = headers as Record<string, string | number>;
  const sent = Object.entries(rest).map(([name, value]) => [name, String(value)]);
  return {headers: {...Object.fromEntries(sent), Authorization: signature.header}, body: new Uint8Array(body)};
}

/** Never throws. One more try when the service failed, unless the news would be too old by then. */
export async function sendTo(
  server: Server,
  push: Push,
  device: PushDevice,
  message: PushMessage,
  delivery: Delivery,
): Promise<Outcome> {
  const {endpoint} = device;
  const expiresAt = server.now() + delivery.ttl * SECOND;
  let problem = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (!isPushEndpoint(endpoint)) throw new Error('the endpoint is not a push service');
      if (attempt > 0) await server.sleep(BEFORE_RETRY);
      const ttl = (expiresAt - server.now()) / SECOND;
      if (ttl < 1) break;
      const request = await requestFor(push, device, message, {...delivery, ttl});
      const answer = await push.fetch(endpoint, {
        method: 'POST',
        ...request,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const words = (await answer.text().catch(() => '')).slice(0, 200);
      if (answer.ok) return 'sent';
      if (answer.status === 404 || answer.status === 410) return 'gone';
      problem = `${answer.status} ${words}`;
      // the same request again would be refused again
      if (answer.status < 500 && answer.status !== 429) break;
    } catch (error) {
      problem = (error as Error).message;
    }
  }
  // the endpoint is a secret: whoever has it can reach the phone
  const service = URL.canParse(endpoint) ? new URL(endpoint).hostname : 'no address';
  console.warn(`A notification was not taken by ${service}: ${problem.replaceAll(endpoint, '…')}`);
  return 'failed';
}

/** Lets a send go on beside the work that caused it. `finishSending` waits for what is left: Google stops an instance's
    clock once its function has returned. */
export function sendBeside(push: Push, work: () => Promise<unknown>): void {
  const sending: Promise<unknown> = work()
    .catch((error: unknown) => console.error('A notification failed', error))
    .finally(() => push.underWay.delete(sending));
  push.underWay.add(sending);
}
export const finishSending = async (push: Push | undefined): Promise<void> =>
  void (await Promise.all([...(push?.underWay ?? [])]));
