// A push service and the browsers behind it: it checks each request as Apple does and opens the payload with the
// browser's own private key, by RFC 8291 and RFC 8188 and without the package that closed it.
import assert from 'node:assert/strict';
import {createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify} from 'node:crypto';
import {ALL_PUSH_KINDS, type PushDevice, type PushPayload} from '../../../src/model/push.ts';
import {createPrivateKey, keysFrom, type PushKeys} from '../../src/push/keys.ts';
import {createPush} from '../../src/push/sender.ts';
import type {Server} from '../../src/server.ts';

const base64url = (value: string) => Buffer.from(value, 'base64url');

export interface Received {
  deviceId: string;
  payload: PushPayload;
  /** the JSON as it arrived */
  text: string;
  headers: Record<string, string>;
  /** encrypted, in bytes */
  size: number;
}

/** throws unless it is signed with this key for this push service, by RFC 8292 and Apple's rules */
function checkSignature(authorization: string, origin: string, {publicKey}: PushKeys) {
  const [, token, key] = /^vapid t=([\w.-]+), ?k=([\w-]+)$/.exec(authorization) ?? [];
  assert.equal(key, publicKey);
  const [header, claims, signature] = token.split('.');
  const point = base64url(publicKey);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: point.subarray(1, 33).toString('base64url'),
    y: point.subarray(33).toString('base64url'),
  };
  const signer = {key: createPublicKey({key: jwk, format: 'jwk'}), dsaEncoding: 'ieee-p1363' as const};
  assert.ok(
    verify('sha256', Buffer.from(`${header}.${claims}`), signer, base64url(signature)),
    'the signature is right',
  );
  assert.equal((JSON.parse(base64url(header).toString()) as {alg: string}).alg, 'ES256');
  const {aud, exp, sub} = JSON.parse(base64url(claims).toString()) as {aud: string; exp: number; sub: string};
  assert.equal(aud, origin);
  const left = exp - Date.now() / 1000;
  assert.ok(left > 0 && left <= 24 * 3600);
  assert.equal(sub, 'https://sports-hub-club.web.app/', 'the site, nobody’s email');
}

export function createPushService() {
  const secret = createPrivateKey();
  const keys = keysFrom(secret) as PushKeys;
  const phones = new Map<string, {curve: ReturnType<typeof createECDH>; auth: Buffer; deviceId: string}>();
  const service = {
    keys,
    received: [] as Received[],
    /** every request, taken or not */
    requests: 0,
    /** what to answer next, first to last; 201 after that */
    answers: [] as (number | 'hangUp')[],
    /** a phone subscribes */
    device(name: string, change: Partial<PushDevice> = {}): PushDevice {
      const curve = createECDH('prime256v1');
      const auth = randomBytes(16);
      const deviceId = 'device-' + name;
      const endpoint = change.endpoint ?? `https://web.push.apple.com/Q${randomBytes(40).toString('base64url')}`;
      phones.set(endpoint, {curve, auth, deviceId});
      return {
        deviceId,
        endpoint,
        keys: {p256dh: curve.generateKeys().toString('base64url'), auth: auth.toString('base64url')},
        choices: ALL_PUSH_KINDS,
        timeZone: 'America/New_York',
        ...change,
      };
    },
    fetch: (async (address: string, request: RequestInit) => {
      service.requests++;
      assert.equal(request.method, 'POST');
      assert.equal(request.redirect, 'manual', 'an answer cannot send the server elsewhere');
      const headers = request.headers as Record<string, string>;
      const body = Buffer.from(request.body as Uint8Array);
      checkSignature(headers.Authorization, new URL(address).origin, keys);
      assert.ok(Number.isInteger(Number(headers.TTL)) && Number(headers.TTL) > 0, 'BadTtl');
      assert.match(headers.Topic, /^[\w-]{1,32}$/, 'BadWebPushTopic');
      assert.match(headers.Urgency, /^(normal|high)$/, 'BadUrgency');
      assert.equal(headers['Content-Encoding'], 'aes128gcm');
      assert.ok(body.length <= 4096, 'PayloadTooLarge');
      const answer = service.answers.shift() ?? 201;
      if (answer === 'hangUp') throw new TypeError('fetch failed');
      if (answer !== 201) return new Response('{"reason":"Whatever"}', {status: answer});

      const phone = phones.get(address);
      if (!phone) return new Response(null, {status: 410});
      const salt = body.subarray(0, 16);
      const theirs = body.subarray(21, 21 + body[20]);
      const shared = phone.curve.computeSecret(theirs);
      const about = Buffer.concat([Buffer.from('WebPush: info\0'), phone.curve.getPublicKey(), theirs]);
      const secretKey = Buffer.from(hkdfSync('sha256', shared, phone.auth, about, 32));
      const derive = (name: string, length: number) =>
        Buffer.from(hkdfSync('sha256', secretKey, salt, Buffer.from(`Content-Encoding: ${name}\0`), length));
      const sealed = body.subarray(21 + body[20]);
      const opener = createDecipheriv('aes-128-gcm', derive('aes128gcm', 16), derive('nonce', 12));
      opener.setAuthTag(sealed.subarray(-16));
      const opened = Buffer.concat([opener.update(sealed.subarray(0, -16)), opener.final()]);
      const end = opened.lastIndexOf(2);
      assert.ok(end > 0 && opened.subarray(end + 1).every((byte) => byte === 0), 'the last record ends with a 2');
      const text = opened.subarray(0, end).toString();
      const payload = JSON.parse(text) as PushPayload;
      service.received.push({deviceId: phone.deviceId, payload, text, headers, size: body.length});
      return new Response(null, {status: 201});
    }) as unknown as typeof fetch,
    /** a server that sends to it */
    connect: (server: Server): Server => ({...server, push: createPush(secret, service.fetch)}),
    bodies: () => service.received.map(({payload}) => payload.body),
    titles: () => service.received.map(({payload}) => payload.title),
  };
  return service;
}
