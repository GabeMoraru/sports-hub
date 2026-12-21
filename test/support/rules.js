// firestore.rules against the Firestore emulator, through its REST API (no extra dependency): each account reads and
// writes only its own users/<uid>/docs, in the {updatedAt, j} shape, never older than the stored copy.
// Run: npm run test:rules (starts the emulator; needs Java and the Firebase CLI), or against one already running:
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node test/support/rules.js
// Not part of npm test or CI (no Java there).
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set: run npm run test:rules');
const project = process.env.GCLOUD_PROJECT || 'demo-rulescheck';
const documents = `http://${host}/v1/projects/${project}/databases/(default)/documents`;

/** the emulator accepts an unsigned token: a header, the claims, no signature */
const tokenFor = (uid) =>
  [
    {alg: 'none', typ: 'JWT'},
    {sub: uid, user_id: uid, iat: 0, exp: 9e9, aud: project, iss: 'x'},
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.') + '.';
const fields = (value) =>
  Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      typeof field === 'number' ? {doubleValue: field} : {stringValue: field},
    ]),
  );
async function write(uid, path, value) {
  const response = await fetch(`${documents}/${path}`, {
    method: 'PATCH',
    headers: {'content-type': 'application/json', ...(uid && {authorization: 'Bearer ' + tokenFor(uid)})},
    body: JSON.stringify({fields: fields(value)}),
  });
  return response.status;
}
async function read(uid, path) {
  const response = await fetch(`${documents}/${path}`, {
    headers: uid ? {authorization: 'Bearer ' + tokenFor(uid)} : {},
  });
  return response.status;
}

// a fresh database
await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, {method: 'DELETE'});

const own = 'users/alice/docs/app.ideas.v1';
assert.equal(await write('alice', own, {updatedAt: 10, j: '{}'}), 200, 'an account writes its own document');
assert.equal(await read('alice', own), 200, 'and reads it');
assert.equal(await read('bob', own), 403, 'another account can not read it');
assert.equal(await read(null, own), 403, 'nor can anyone signed out');
assert.equal(await write('bob', own, {updatedAt: 99, j: '{}'}), 403, 'nor write it');
assert.equal(await write('alice', own, {updatedAt: 5, j: '{"old":1}'}), 403, 'an older copy never replaces a newer');
assert.equal(await write('alice', own, {updatedAt: 10, j: '{"same":1}'}), 403, 'nor one just as old');
assert.equal(await write('alice', own, {updatedAt: 11, j: '{"new":1}'}), 200, 'a newer copy does');
assert.equal(await write('alice', 'users/alice/docs/x', {updatedAt: 1, j: '{}', extra: 'no'}), 403, 'only the shape');
assert.equal(await write('alice', 'users/alice/docs/y', {updatedAt: '1', j: '{}'}), 403, 'updatedAt is a number');
assert.equal(await write('alice', 'users/alice/docs/z', {updatedAt: 1, j: 'x'.repeat(900001)}), 403, 'j has a limit');
assert.equal(await write('alice', 'elsewhere/doc', {updatedAt: 1, j: '{}'}), 403, 'nothing else is writable');
console.log('Passed firestore.rules');
