// firestore.rules and database.rules.json against the Firebase emulators, through their REST APIs (no extra dependency):
// a stranger can only ask to join, members read the club, and nobody writes chips, bets, lines or standings or sees
// another's stake or bankroll before betting closes.
// Run: npm run test:rules (starts the emulators; needs Java and downloads the Firebase CLI).
// Not part of npm test or CI (no Java there).
import assert from 'node:assert/strict';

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
async function check(expected, actual, what) {
  assert.equal(await actual, expected, what);
}
const ALLOWED = 200,
  // the Realtime Database answers 401 to a refusal, Firestore 403
  REFUSED = 403,
  REALTIME_REFUSED = 401;

// ---- a club: an owner, two members, one waiting; one week still open and one closed
await fetch(`http://${firestoreHost}/emulator/v1/projects/${project}/databases/(default)/documents`, {
  method: 'DELETE',
});
await check(ALLOWED, realtime('server', 'PUT', 'members', {alice: true, bob: true, olive: true}), 'seed members');
await check(ALLOWED, realtime('server', 'PUT', 'live', {401: {checkedAt: 1}}), 'seed a live game');
const databaseRules = await (
  await import('node:fs/promises')
).readFile(new URL('../../database.rules.json', import.meta.url), 'utf8');
await fetch(`http://${databaseHost}/.settings/rules.json?${namespace}`, {
  method: 'PUT',
  headers: authorization('server'),
  body: databaseRules,
});
const person = (id, role) => ({id, displayName: id, photoUrl: '', role});
for (const [id, role] of [
  ['olive', 'owner'],
  ['alice', 'member'],
  ['bob', 'member'],
  ['walt', 'waiting'],
])
  await check(ALLOWED, write('server', 'members/' + id, {...person(id, role), tier: 'bronze'}), 'seed ' + id);
await write('server', 'weeks/open', {bettingClosesAt: Date.now() + HOUR});
await write('server', 'weeks/closed', {bettingClosesAt: Date.now() - HOUR});
for (const week of ['open', 'closed'])
  for (const id of ['alice', 'bob']) {
    await write('server', `weeks/${week}/bankrolls/${id}`, {memberId: id, chips: 400});
    await write('server', `bets/${week}-${id}`, {memberId: id, weekId: week, stake: 100});
    await write('server', `ledger/${week}-${id}:stake`, {memberId: id, weekId: week, chips: -100});
  }
const CLUB_DOCUMENTS = ['games/401', 'boards/nfl', 'props/401', 'seasons/s1', 'feed/f1', 'publicBets/b1', 'weeks/open'];
for (const path of CLUB_DOCUMENTS.slice(0, -1)) await write('server', path, {text: 'x'});

// ---- a stranger: one waiting document of their own, nothing else
const request = (id, extra = {}) => ({...person(id, 'waiting'), ...extra});
await check(REFUSED, write(null, 'members/sam', request('sam')), 'signed out, nobody can ask to join');
await check(REFUSED, write('sam', 'members/zoe', request('zoe')), 'nor ask for someone else');
for (const [what, extra] of [
  ['as a member', {role: 'member'}],
  ['as the owner', {role: 'owner'}],
  ['with a tier', {tier: 'diamond'}],
  ['with a made-up field', {chips: 5000}],
  ["with another person's id", {id: 'alice'}],
  ['with a photo from anywhere', {photoUrl: 'https://tracker.example/x.png'}],
  ['with an endless name', {displayName: 'x'.repeat(41)}],
  ['without a name', {displayName: ''}],
  ['with an old join date', {joinedAt: 1}],
])
  await check(REFUSED, write('sam', 'members/sam', request('sam', extra)), 'a stranger can not ask to join ' + what);
await check(
  ALLOWED,
  write('sam', 'members/sam', request('sam', {tier: 'bronze', joinedAt: Date.now()})),
  'a stranger asks to join',
);
await check(ALLOWED, read('sam', 'members/sam'), 'and sees their own request');
await check(REFUSED, write('sam', 'members/sam', request('sam', {displayName: 'Other'})), 'but can not change it');
await check(REFUSED, remove('sam', 'members/sam'), 'nor delete it');
for (const uid of [null, 'nobody', 'sam', 'walt']) {
  const who = uid ?? 'signed out';
  for (const path of [...CLUB_DOCUMENTS, 'members/alice', 'bets/closed-alice', 'weeks/closed/bankrolls/alice'])
    await check(REFUSED, read(uid, path), `${who} can not read ${path}`);
  await check(REFUSED, list(uid, 'members'), `${who} can not list members`);
  await check(REFUSED, list(uid, 'publicBets'), `${who} can not list bets`);
  await check(REFUSED, write(uid, `users/${uid}/docs/x`, {updatedAt: 1, j: '{}'}), `${who} can not store anything`);
  await check(REALTIME_REFUSED, realtime(uid, 'GET', 'live/401'), `${who} can not read live games`);
  await check(REALTIME_REFUSED, realtime(uid, 'PUT', `watching/401/${uid}`, true), `${who} can not start the poller`);
}

// ---- a member reads the club and writes none of it
for (const path of CLUB_DOCUMENTS) await check(ALLOWED, read('alice', path), 'a member reads ' + path);
await check(ALLOWED, list('alice', 'members'), 'a member lists the club');
for (const uid of ['alice', 'olive'])
  for (const path of [
    ...CLUB_DOCUMENTS,
    'members/alice',
    'members/olive',
    'bets/open-alice',
    'bets/new',
    'ledger/open-alice:payout',
    'weeks/open/bankrolls/alice',
    'publicBets/open-alice',
    'server/sgoBudget',
    'settlements/401',
  ]) {
    await check(REFUSED, write(uid, path, {chips: 9999}), `${uid} can not write ${path}`);
    await check(REFUSED, remove(uid, path), `${uid} can not delete ${path}`);
  }
await check(REFUSED, read('olive', 'server/sgoBudget'), "the server's own documents stay private");
await check(REFUSED, read('olive', 'settlements/401'), 'settlements too');

// ---- stakes and bankrolls stay secret until betting closes, from the owner too
await check(ALLOWED, read('alice', 'bets/open-alice'), 'a bettor reads their bet');
await check(ALLOWED, list('alice', 'bets', {memberId: 'alice'}), 'and lists their bets');
await check(ALLOWED, read('alice', 'weeks/open/bankrolls/alice'), 'and their bankroll');
await check(ALLOWED, list('alice', 'ledger', {memberId: 'alice'}), 'and their ledger');
for (const uid of ['bob', 'olive']) {
  await check(REFUSED, read(uid, 'bets/open-alice'), `${uid} can not read another's bet`);
  await check(REFUSED, list(uid, 'bets', {memberId: 'alice'}), `${uid} can not list another's bets`);
  await check(REFUSED, list(uid, 'bets'), `${uid} can not list every bet`);
  await check(REFUSED, read(uid, 'ledger/open-alice:stake'), `${uid} can not read another's ledger`);
  await check(REFUSED, read(uid, 'weeks/open/bankrolls/alice'), `${uid} can not read an open bankroll`);
  await check(REFUSED, list(uid, 'bankrolls', {parent: '/weeks/open'}), `${uid} can not list open bankrolls`);
}
await check(ALLOWED, read('bob', 'weeks/closed/bankrolls/alice'), 'once betting closes, bankrolls are public');
await check(ALLOWED, list('bob', 'bankrolls', {parent: '/weeks/closed'}), 'as a list too');

// ---- synced settings: a member's own, in the {updatedAt, j} shape, never older than the stored copy
const own = 'users/alice/docs/app.ideas.v1';
await check(ALLOWED, write('alice', own, {updatedAt: 10, j: '{}'}), 'a member writes their own settings');
await check(ALLOWED, read('alice', own), 'and reads them');
await check(REFUSED, read('bob', own), 'another member can not read them');
await check(REFUSED, write('bob', own, {updatedAt: 99, j: '{}'}), 'nor write them');
await check(REFUSED, write('alice', own, {updatedAt: 5, j: '{"old":1}'}), 'an older copy never replaces a newer');
await check(REFUSED, write('alice', own, {updatedAt: 10, j: '{"same":1}'}), 'nor one just as old');
await check(ALLOWED, write('alice', own, {updatedAt: 11, j: '{"new":1}'}), 'a newer copy does');
await check(REFUSED, write('alice', 'users/alice/docs/x', {updatedAt: 1, j: '{}', extra: 'no'}), 'only the shape');
await check(REFUSED, write('alice', 'users/alice/docs/y', {updatedAt: '1', j: '{}'}), 'updatedAt is a number');
await check(REFUSED, write('alice', 'users/alice/docs/z', {updatedAt: 1, j: 'x'.repeat(900001)}), 'j has a limit');
await check(REFUSED, write('alice', 'elsewhere/doc', {updatedAt: 1, j: '{}'}), 'nothing else is writable');

// ---- the Realtime Database
await check(ALLOWED, realtime('alice', 'GET', 'live/401'), 'a member reads a live game');
await check(ALLOWED, realtime('alice', 'PUT', 'watching/401/alice', true), 'and says they are watching');
await check(ALLOWED, realtime('alice', 'PUT', 'watching/401/alice', {'.sv': 'timestamp'}), 'or since when');
await check(ALLOWED, realtime('alice', 'DELETE', 'watching/401/alice'), 'and that they stopped');
await check(REALTIME_REFUSED, realtime('alice', 'PUT', 'watching/401/bob', true), 'nobody watches for someone else');
await check(REALTIME_REFUSED, realtime('alice', 'PUT', 'watching/401/alice', {big: 'x'}), 'or stores data there');
await check(REALTIME_REFUSED, realtime('alice', 'PUT', 'watching/x-y/alice', true), 'or watches what is not a game');
for (const path of ['live/401', 'members/walt', 'server/pollerLease', 'members/alice', 'elsewhere'])
  await check(REALTIME_REFUSED, realtime('alice', 'PUT', path, true), `a member can not write ${path}`);
for (const path of ['members', 'watching', 'server/pollerLease', ''])
  await check(REALTIME_REFUSED, realtime('alice', 'GET', path), `a member can not read /${path}`);
console.log('Passed firestore.rules and database.rules.json');
