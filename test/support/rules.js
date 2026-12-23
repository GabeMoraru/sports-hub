// firestore.rules and database.rules.json against the Firebase emulators, through their REST APIs (no extra dependency):
// a stranger can do nothing, members read the club, and nobody writes chips, bets, lines or standings or sees
// another's stake or bankroll before betting closes.
// Run: npm run test:rules (starts the emulators; needs Java and downloads the Firebase CLI).
// Not part of npm test; CI runs it in its server job.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!firestoreHost || !databaseHost) throw new Error('The emulators are not running: use npm run test:rules');
const project = process.env.GCLOUD_PROJECT || 'demo-sports-hub';
const documents = `http://${firestoreHost}/v1/projects/${project}/databases/(default)/documents`;
const namespace = `ns=${project}-default-rtdb`;
const HOUR = 3_600_000;

/** the emulator accepts an unsigned token: a header, the claims, no signature */
const tokenFor = (uid) =>
  [
    {alg: 'none', typ: 'JWT'},
    {sub: uid, user_id: uid, iat: 1, exp: 9e9, aud: project, iss: 'https://securetoken.google.com/' + project},
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.') + '.';
/** "owner" is the emulator's word for the Admin SDK: rules do not apply */
const authorization = (uid) =>
  uid === 'server' ? {authorization: 'Bearer owner'} : uid ? {authorization: 'Bearer ' + tokenFor(uid)} : {};
const toValue = (field) =>
  typeof field === 'number'
    ? {integerValue: String(field)}
    : typeof field === 'boolean'
      ? {booleanValue: field}
      : {stringValue: field};
const fields = (value) => Object.fromEntries(Object.entries(value).map(([key, field]) => [key, toValue(field)]));

async function firestore(uid, method, path, body) {
  const response = await fetch(`${documents}${path}`, {
    method,
    headers: {'content-type': 'application/json', ...authorization(uid)},
    ...(body && {body: JSON.stringify(body)}),
  });
  await response.arrayBuffer();
  return response.status;
}
const write = (uid, path, value) => firestore(uid, 'PATCH', '/' + path, {fields: fields(value)});
const remove = (uid, path) => firestore(uid, 'DELETE', '/' + path);
const read = (uid, path) => firestore(uid, 'GET', '/' + path);
const list = (uid, collectionId, {parent = '', memberId} = {}) =>
  firestore(uid, 'POST', `${parent}:runQuery`, {
    structuredQuery: {
      from: [{collectionId}],
      ...(memberId && {
        where: {fieldFilter: {field: {fieldPath: 'memberId'}, op: 'EQUAL', value: toValue(memberId)}},
      }),
    },
  });
async function realtime(uid, method, path, value) {
  // a person's token goes in the address here: a Bearer header means an administrator
  const auth = uid && uid !== 'server' ? '&auth=' + tokenFor(uid) : '';
  const response = await fetch(`http://${databaseHost}/${path}.json?${namespace}${auth}`, {
    method,
    headers: uid === 'server' ? authorization(uid) : {},
    ...(value !== undefined && {body: JSON.stringify(value)}),
  });
  await response.arrayBuffer();
  return response.status;
}
/** the server's own time, as the phone asks for it */
const NOW = {'.sv': 'timestamp'};
async function check(expected, actual, what) {
  assert.equal(await actual, expected, what);
}
const ALLOWED = 200,
  // the Realtime Database answers 401 to a refusal, Firestore 403
  REFUSED = 403,
  REALTIME_REFUSED = 401;

// ---- two members, one week still open and one closed
await fetch(`http://${firestoreHost}/emulator/v1/projects/${project}/databases/(default)/documents`, {
  method: 'DELETE',
});
await check(ALLOWED, realtime('server', 'PUT', 'members', {alice: true, bob: true}), 'seed members');
await check(ALLOWED, realtime('server', 'PUT', 'live', {401: {checkedAt: 1}}), 'seed a live game');
const databaseRules = await (
  await import('node:fs/promises')
).readFile(new URL('../../database.rules.json', import.meta.url), 'utf8');
await fetch(`http://${databaseHost}/.settings/rules.json?${namespace}`, {
  method: 'PUT',
  headers: authorization('server'),
  body: databaseRules,
});
const person = (id) => ({id, username: id, photoUrl: '', tier: 'bronze'});
for (const id of ['alice', 'bob']) {
  await check(ALLOWED, write('server', 'members/' + id, person(id)), 'seed ' + id);
  await check(ALLOWED, write('server', 'usernames/' + id, {memberId: id}), 'seed the name ' + id);
}
await write('server', 'weeks/open', {bettingClosesAt: Date.now() + HOUR});
await write('server', 'weeks/closed', {bettingClosesAt: Date.now() - HOUR});
for (const week of ['open', 'closed'])
  for (const id of ['alice', 'bob']) {
    await write('server', `weeks/${week}/bankrolls/${id}`, {memberId: id, chips: 400});
    await write('server', `weeks/${week}/cardPicks/${id}`, {memberId: id});
    await write('server', `bets/${week}-${id}`, {memberId: id, weekId: week, stake: 100});
    await write('server', `ledger/${week}-${id}:stake`, {memberId: id, weekId: week, chips: -100});
  }
const SHARED_DOCUMENTS = [
  'games/401',
  'boards/nfl',
  'props/401',
  'seasons/s1',
  'feed/f1',
  'history/bob',
  'publicBets/b1',
  'config/push',
  'groupParlays/open',
  'cards/2026-10-08',
  'cardTables/open',
  'weeks/open',
];
for (const path of SHARED_DOCUMENTS.slice(0, -1)) await write('server', path, {text: 'x'});

// ---- a stranger, signed in with Google but without a username: nothing at all
await check(404, read('sam', 'members/sam'), 'a stranger learns that they have no profile yet');
await check(REFUSED, write('sam', 'members/sam', person('sam')), 'but can not make one without the server');
await check(REFUSED, write('sam', 'usernames/sam', {memberId: 'sam'}), 'nor claim a name');
for (const uid of [null, 'sam']) {
  const who = uid ?? 'signed out';
  for (const path of [
    ...SHARED_DOCUMENTS,
    'members/alice',
    'usernames/alice',
    'bets/closed-alice',
    'weeks/closed/bankrolls/alice',
    'weeks/closed/cardPicks/alice',
  ])
    await check(REFUSED, read(uid, path), `${who} can not read ${path}`);
  await check(REFUSED, list(uid, 'members'), `${who} can not list members`);
  await check(REFUSED, list(uid, 'publicBets'), `${who} can not list bets`);
  await check(REFUSED, write(uid, `users/${uid}/docs/x`, {updatedAt: 1, j: '{}'}), `${who} can not store anything`);
  await check(REALTIME_REFUSED, realtime(uid, 'GET', 'live/401'), `${who} can not read live games`);
  await check(REALTIME_REFUSED, realtime(uid, 'GET', 'boardChanges/nfl'), `${who} can not read the scores`);
  await check(REALTIME_REFUSED, realtime(uid, 'PUT', `watching/401/${uid}`, true), `${who} can not start the poller`);
  await check(REALTIME_REFUSED, realtime(uid, 'GET', 'rail/401'), `${who} can not see who is at the rail`);
  await check(REALTIME_REFUSED, realtime(uid, 'PUT', `rail/401/${uid}`, {at: NOW}), `${who} can not stand there`);
}

// ---- a member reads what is shared and writes none of it
for (const path of SHARED_DOCUMENTS) await check(ALLOWED, read('alice', path), 'a member reads ' + path);
await check(ALLOWED, list('alice', 'members'), 'a member lists the members');
for (const path of [
  ...SHARED_DOCUMENTS,
  'members/alice',
  'members/bob',
  'usernames/alice',
  'usernames/new',
  'bets/open-alice',
  'bets/new',
  'ledger/open-alice:payout',
  'weeks/open/bankrolls/alice',
  'weeks/open/cardPicks/alice',
  'publicBets/open-alice',
  'server/sgoBudget',
  'settlements/401',
  'identities/abc',
  'pushDevices/alice/devices/phone-1',
  'pushQueue/alice',
  'config/other',
]) {
  await check(REFUSED, write('alice', path, {chips: 9999}), 'a member can not write ' + path);
  await check(REFUSED, remove('alice', path), 'a member can not delete ' + path);
}
await write('server', 'pushDevices/alice/devices/phone-1', {memberId: 'alice', endpoint: 'x'});
await write('server', 'pushQueue/alice', {memberId: 'alice', lookAt: 0});
for (const uid of ['alice', 'bob'])
  await check(REFUSED, list(uid, 'devices', {parent: '/pushDevices/alice'}), `${uid} can not list alice's devices`);
for (const path of [
  'server/sgoBudget',
  'settlements/401',
  'usernames/bob',
  'identities/abc',
  'pushDevices/alice/devices/phone-1',
  'pushQueue/alice',
  'config/other',
])
  await check(REFUSED, read('alice', path), "the server's own documents stay private: " + path);

// ---- stakes and bankrolls stay secret until betting closes
await check(ALLOWED, read('alice', 'bets/open-alice'), 'a bettor reads their bet');
await check(ALLOWED, list('alice', 'bets', {memberId: 'alice'}), 'and lists their bets');
await check(ALLOWED, read('alice', 'weeks/open/bankrolls/alice'), 'and their bankroll');
await check(ALLOWED, read('alice', 'weeks/open/cardPicks/alice'), 'and their picks on the card');
await check(404, read('alice', 'weeks/new/cardPicks/alice'), 'even before the first one');
await check(ALLOWED, list('alice', 'ledger', {memberId: 'alice'}), 'and their ledger');
for (const uid of ['bob', 'sam']) {
  await check(REFUSED, read(uid, 'bets/open-alice'), `${uid} can not read another's bet`);
  await check(REFUSED, list(uid, 'bets', {memberId: 'alice'}), `${uid} can not list another's bets`);
  await check(REFUSED, list(uid, 'bets'), `${uid} can not list every bet`);
  await check(REFUSED, read(uid, 'ledger/open-alice:stake'), `${uid} can not read another's ledger`);
  await check(REFUSED, read(uid, 'weeks/open/bankrolls/alice'), `${uid} can not read an open bankroll`);
  await check(REFUSED, list(uid, 'bankrolls', {parent: '/weeks/open'}), `${uid} can not list open bankrolls`);
}
for (const week of ['open', 'closed']) {
  await check(REFUSED, read('bob', `weeks/${week}/cardPicks/alice`), `nobody reads another's picks (${week})`);
  await check(REFUSED, list('bob', 'cardPicks', {parent: '/weeks/' + week}), `nor everyone's (${week})`);
}
await check(ALLOWED, read('bob', 'weeks/closed/bankrolls/alice'), 'once betting closes, bankrolls are public');
await check(ALLOWED, list('bob', 'bankrolls', {parent: '/weeks/closed'}), 'as a list too');

// ---- synced settings: a member's own, in the {updatedAt, j} shape, never older than the stored copy
const own = 'users/alice/docs/sports-hub.lastSeen.v1';
await check(ALLOWED, write('alice', own, {updatedAt: 10, j: '{}'}), 'a member writes their own settings');
await check(ALLOWED, read('alice', own), 'and reads them');
await check(REFUSED, read('bob', own), 'another member can not read them');
await check(REFUSED, write('bob', own, {updatedAt: 99, j: '{}'}), 'nor write them');
await check(REFUSED, write('alice', own, {updatedAt: 5, j: '{"old":1}'}), 'an older copy never replaces a newer');
await check(REFUSED, write('alice', own, {updatedAt: 10, j: '{"same":1}'}), 'nor one just as old');
await check(ALLOWED, write('alice', own, {updatedAt: 11, j: '{"new":1}'}), 'a newer copy does');
await check(
  REFUSED,
  write('alice', 'users/alice/docs/sports-hub.firstRun.v1', {updatedAt: 1, j: '{}', extra: 'no'}),
  'only the shape',
);
await check(
  REFUSED,
  write('alice', 'users/alice/docs/sports-hub.firstRun.v1', {updatedAt: '1', j: '{}'}),
  'updatedAt is a number',
);
await check(
  REFUSED,
  write('alice', 'users/alice/docs/sports-hub.firstRun.v1', {updatedAt: 1, j: 'x'.repeat(50001)}),
  'j has a limit',
);
// every name the app saves under, and no other: a new one belongs in firestore.rules too
const source = new URL('../../src/', import.meta.url);
const savedNames = readdirSync(source, {recursive: true})
  .filter((path) => /\.(ts|svelte)$/.test(path))
  .flatMap((path) => [...readFileSync(new URL(path, source), 'utf8').matchAll(/= persisted\(\s*'(\w+)'/g)])
  .map(([, name]) => name);
assert.ok(savedNames.includes('lastSeen') && savedNames.length >= 6, 'the saved names are found');
for (const name of savedNames)
  await check(ALLOWED, write('alice', `users/alice/docs/sports-hub.${name}.v2`, {updatedAt: 1, j: '{}'}), name);
for (const key of [
  'x',
  'other-app.lastSeen.v1',
  'sports-hub.v1',
  'sports-hub.a1.v1',
  'sports-hub.madeUp.v1',
  'sports-hub.lastSeen.v0',
  'sports-hub.lastSeen.v100',
])
  await check(
    REFUSED,
    write('alice', 'users/alice/docs/' + key, {updatedAt: 1, j: '{}'}),
    'not a key of the app: ' + key,
  );
await check(REFUSED, write('alice', 'elsewhere/doc', {updatedAt: 1, j: '{}'}), 'nothing else is writable');

// ---- the Realtime Database
await check(ALLOWED, realtime('alice', 'GET', 'live/401'), 'a member reads a live game');
await check(ALLOWED, realtime('alice', 'GET', 'boardChanges/nfl'), 'and the scores of a board');
await check(REALTIME_REFUSED, realtime('alice', 'GET', 'live'), 'but not every game at once');
await check(ALLOWED, realtime('alice', 'PUT', 'watching/401/alice', true), 'and says they are watching');
await check(ALLOWED, realtime('alice', 'PUT', 'watching/401/alice', {'.sv': 'timestamp'}), 'or since when');
await check(ALLOWED, realtime('alice', 'DELETE', 'watching/401/alice'), 'and that they stopped');
await check(REALTIME_REFUSED, realtime('alice', 'PUT', 'watching/401/bob', true), 'nobody watches for someone else');
await check(REALTIME_REFUSED, realtime('alice', 'PUT', 'watching/401/alice', {big: 'x'}), 'or stores data there');
await check(REALTIME_REFUSED, realtime('alice', 'PUT', 'watching/x-y/alice', true), 'or watches what is not a game');
// the rail: my own entry only, one of the four reactions, and time between two
const rail = (value, path = 'rail/401/alice') => realtime('alice', 'PUT', path, value);
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
await check(REALTIME_REFUSED, rail({at: NOW, reaction: 'fire'}), 'nobody throws from outside');
await check(ALLOWED, rail({at: NOW}), 'a member comes to the rail');
await check(ALLOWED, realtime('bob', 'GET', 'rail/401'), 'another member sees them');
await check(REALTIME_REFUSED, realtime('alice', 'GET', 'rail'), 'but not every rail at once');
await check(REALTIME_REFUSED, rail({at: NOW, reaction: 'fire'}), 'a slip waits its turn');
await pause(2100);
for (const [value, what] of [
  [{at: 5, reaction: 'fire'}, 'the time is the server’s'],
  [{reaction: 'fire'}, 'and always there'],
  [{at: NOW, reaction: 'boo'}, 'one of the four'],
  [{at: NOW, reaction: 'fire', text: 'hi'}, 'and nothing else'],
  [true, 'an entry has a shape'],
])
  await check(REALTIME_REFUSED, rail(value), what);
await check(ALLOWED, rail({at: NOW, reaction: 'fire'}), 'then it flies');
await check(REALTIME_REFUSED, rail({at: NOW, reaction: 'laugh'}), 'the next one waits again');
await check(REALTIME_REFUSED, rail({at: NOW}, 'rail/401/bob'), 'nobody stands there for someone else');
await check(REALTIME_REFUSED, rail(null, 'rail/401/bob'), 'or sends them away');
await check(REALTIME_REFUSED, rail({at: NOW}, 'rail/x-y/alice'), 'or at what is not a game');
await check(ALLOWED, rail(null), 'and leaves');
for (const path of [
  'live/401',
  'boardChanges/nfl',
  'playing/nba/401',
  'members/sam',
  'server/pollerLease',
  'members/alice',
  'elsewhere',
])
  await check(REALTIME_REFUSED, realtime('alice', 'PUT', path, true), `a member can not write ${path}`);
for (const path of ['members', 'watching', 'server/pollerLease', ''])
  await check(REALTIME_REFUSED, realtime('alice', 'GET', path), `a member can not read /${path}`);
console.log('Passed firestore.rules and database.rules.json');
