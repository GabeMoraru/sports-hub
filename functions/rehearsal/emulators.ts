/* The emulators as the rehearsals use them: the admin's Firestore with every read and write counted as Firestore bills
   it, a second one whose process can be killed between two writes, and one member's phone, which goes through the rules. */
import {deleteApp, initializeApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {readFile} from 'node:fs/promises';
import {Firestore, getFirestore, Query, Transaction, WriteBatch} from 'firebase-admin/firestore';

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!firestoreHost || !databaseHost) throw new Error('The emulators are not running: use npm run rehearse:season');
const projectId = process.env.GCLOUD_PROJECT ?? 'demo-sports-hub';
if (!projectId.startsWith('demo-')) throw new Error('A rehearsal only ever runs in a demo- project');

const options = {projectId, databaseURL: `http://${databaseHost}?ns=${projectId}-default-rtdb`};
const app = initializeApp(options);
const doomedApp = initializeApp(options, 'doomed');
export const firestore = getFirestore(app);
export const realtime = getDatabase(app);
export const doomedFirestore = getFirestore(doomedApp);
export const stopEmulators = () => Promise.all([deleteApp(app), deleteApp(doomedApp)]);

/**
 * firestore.rules as they are, but for the clock: the rules read real time, a rehearsal has its own. Whoever changes
 * how the rules ask for the time hears of it here.
 */
export async function loadRulesOnScriptedClock() {
  const rules = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const REAL_TIME = 'request.time.toMillis()';
  if (rules.split(REAL_TIME).length !== 2) throw new Error('firestore.rules no longer ask for the time in one place');
  const content = rules.replace(REAL_TIME, 'get(/databases/$(database)/documents/server/clock).data.now');
  const address = `http://${firestoreHost}/emulator/v1/projects/${projectId}:securityRules`;
  const body = JSON.stringify({rules: {files: [{name: 'firestore.rules', content}]}});
  const response = await fetch(address, {method: 'PUT', body});
  if (!response.ok) throw new Error('The emulator refused the rules: ' + (await response.text()));
}
export const setRulesClock = (now: number) => firestore.doc('server/clock').set({now});

export async function clearEmulators() {
  const address = `http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`;
  // a run that was cut off may still hold a transaction open
  for (let attempt = 0; (await firestore.collection('weeks').limit(1).get()).size || !attempt; attempt++) {
    if (attempt > 20) throw new Error('The Firestore emulator cannot be emptied');
    await fetch(address, {method: 'DELETE'});
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  await realtime.ref().remove();
}

// ---- the meter: what Firestore would bill, whoever does it on the server

export const meter = {reads: 0, writes: 0};
/** what a piece of work cost */
export async function measure(work: () => Promise<unknown>) {
  const before = {...meter};
  await work();
  return {reads: meter.reads - before.reads, writes: meter.writes - before.writes};
}

/** commits left before the doomed process dies; null while it is healthy */
let commitsLeft: number | null = null;
export const killAfter = (commits: number) => void (commitsLeft = commits);
export const isKilled = () => commitsLeft !== null && commitsLeft < 0;
export const revive = () => void (commitsLeft = null);

// the methods every read and write of the Admin SDK goes through; private ones, so a new version may rename them, and
// the counts then stay at zero, which the rehearsals notice
type Method = (this: unknown, ...input: never[]) => Promise<unknown>;
function wrap(prototype: object, name: string, wrapper: (original: Method) => Method) {
  const methods = prototype as Record<string, Method>;
  if (typeof methods[name] !== 'function') throw new Error(`The Admin SDK has no ${name} any more`);
  methods[name] = wrapper(methods[name]);
}
const countOf = (found: unknown) =>
  Array.isArray(found) ? found.length : Math.max(1, (found as {size?: number} | null)?.size ?? 1);
const counted = (original: Method): Method =>
  async function (this: unknown, ...input) {
    const found = await original.apply(this, input);
    meter.reads += countOf(found);
    return found;
  };
wrap(Query.prototype, 'get', counted);
// one document's `get` asks through here too
wrap(Firestore.prototype, 'getAll', counted);
wrap(Transaction.prototype, 'get', counted);
wrap(Transaction.prototype, 'getAll', counted);
wrap(
  WriteBatch.prototype,
  '_commit',
  (original) =>
    async function (this: unknown, ...input) {
      const batch = this as {_ops: unknown[]; _firestore: unknown};
      const writes = batch._ops.length;
      const isDoomed = batch._firestore === doomedFirestore && commitsLeft !== null;
      if (isDoomed && commitsLeft! <= 0) {
        commitsLeft = -1;
        throw new Error('killed');
      }
      const answer = await original.apply(this, input);
      meter.writes += writes;
      if (isDoomed) commitsLeft!--;
      return answer;
    },
);

/** The emulator takes seconds over two transactions that touch the same collection, which Google's does not: here they
    wait for each other's end, unless the rehearsal asks for the real crowding. */
export const crowding = {isReal: false};
let lastTransaction: Promise<unknown> = Promise.resolve();
wrap(
  Firestore.prototype,
  'runTransaction',
  (original) =>
    function (this: unknown, ...input) {
      const run = () => original.apply(this, input);
      const answer = crowding.isReal ? run() : lastTransaction.then(run, run);
      lastTransaction = answer.catch(() => {});
      return answer;
    },
);

// ---- a member's phone

/** the emulator accepts an unsigned token */
const tokenFor = (uid: string) =>
  [
    {alg: 'none', typ: 'JWT'},
    {sub: uid, user_id: uid, iat: 1, exp: 9e9, aud: projectId, iss: 'https://securetoken.google.com/' + projectId},
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.') + '.';

interface RestValue {
  mapValue?: {fields?: Record<string, RestValue>};
  arrayValue?: {values?: RestValue[]};
  integerValue?: string;
  doubleValue?: number;
  stringValue?: string;
  booleanValue?: boolean;
}
function plain(value: RestValue): unknown {
  if (value.mapValue) return plainFields(value.mapValue.fields ?? {});
  if (value.arrayValue) return (value.arrayValue.values ?? []).map(plain);
  if (value.integerValue !== undefined) return Number(value.integerValue);
  return value.doubleValue ?? value.stringValue ?? value.booleanValue ?? null;
}
const plainFields = (fields: Record<string, RestValue>) =>
  Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, plain(value)]));

const documents = `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents`;
export interface PhoneQuery {
  where?: [string, string | boolean];
  orderBy?: string;
  limit?: number;
}
/** null when the rules refuse */
export function phoneOf(uid: string) {
  const headers = {'content-type': 'application/json', authorization: 'Bearer ' + tokenFor(uid)};
  const phone = {
    uid,
    /** documents the phone was sent */
    reads: 0,
    async document<Value>(path: string): Promise<Value | undefined | null> {
      const response = await fetch(`${documents}/${path}`, {headers});
      phone.reads++;
      const answer = (await response.json()) as {fields?: Record<string, RestValue>};
      if (response.status === 403) return null;
      return response.ok ? (plainFields(answer.fields ?? {}) as Value) : undefined;
    },
    async list<Value>(path: string, {where, orderBy, limit}: PhoneQuery = {}): Promise<Value[] | null> {
      const parent = path.includes('/') ? '/' + path.slice(0, path.lastIndexOf('/')) : '';
      const value = where && (typeof where[1] === 'string' ? {stringValue: where[1]} : {booleanValue: where[1]});
      const structuredQuery = {
        from: [{collectionId: path.split('/').pop()}],
        ...(where && {where: {fieldFilter: {field: {fieldPath: where[0]}, op: 'EQUAL', value}}}),
        ...(orderBy && {orderBy: [{field: {fieldPath: orderBy}, direction: 'DESCENDING'}]}),
        ...(limit && {limit}),
      };
      const body = JSON.stringify({structuredQuery});
      const response = await fetch(`${documents}${parent}:runQuery`, {method: 'POST', headers, body});
      const answer = (await response.json()) as {document?: {fields?: Record<string, RestValue>}}[];
      if (response.status === 403) return null;
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      const found = answer.flatMap(({document}) => (document ? [plainFields(document.fields ?? {}) as Value] : []));
      phone.reads += Math.max(1, found.length);
      return found;
    },
  };
  return phone;
}
export type Phone = ReturnType<typeof phoneOf>;
