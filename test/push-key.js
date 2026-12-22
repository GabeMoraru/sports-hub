// Run in Node. The key notifications are signed with is made once and never replaced, whatever gcloud answers, and is
// never part of a command (scripts/push-key.js).
import assert from 'node:assert/strict';
import {keysFrom} from '../functions/src/push/keys.ts';
import {ensurePushKey, PUSH_SECRET} from '../scripts/push-key.js';

/** a Secret Manager with these versions of the key, newest first; null: no such secret */
function fakeGcloud(versions, {fails = ''} = {}) {
  const made = [];
  const gcloud = (args, input) => {
    const command = args.slice(0, args.indexOf(PUSH_SECRET) > 0 ? args.indexOf(PUSH_SECRET) : 2).join(' ');
    if (command === fails) throw new Error('refused');
    if (command === 'secrets list')
      return ['projects/1/secrets/SGO_API_KEY', ...(versions ? ['projects/1/secrets/' + PUSH_SECRET] : [])].join('\n');
    if (command === 'secrets versions list') return versions.join('\n') + '\n';
    assert.ok(['secrets create', 'secrets versions add'].includes(command), command);
    assert.ok(!args.join(' ').includes(input), 'the key is typed in, never an argument');
    made.push({command, key: input});
    return '';
  };
  return {gcloud, made};
}

const first = fakeGcloud(null);
assert.equal(ensurePushKey(first.gcloud), true);
assert.equal(first.made[0].command, 'secrets create');
const keys = keysFrom(first.made[0].key);
assert.equal(Buffer.from(keys.publicKey, 'base64url').length, 65, 'the server can work with what was made');

const again = fakeGcloud(['enabled']);
assert.equal(ensurePushKey(again.gcloud), false);
assert.deepEqual(again.made, [], 'an existing key stays');

const cutOff = fakeGcloud([]);
assert.equal(ensurePushKey(cutOff.gcloud), true);
assert.equal(cutOff.made[0].command, 'secrets versions add');

for (const state of ['disabled', 'destroyed']) {
  const {gcloud, made} = fakeGcloud([state, 'enabled']);
  assert.throws(() => ensurePushKey(gcloud), new RegExp(state));
  assert.deepEqual(made, []);
}
for (const fails of ['secrets list', 'secrets versions list']) {
  const {gcloud, made} = fakeGcloud(['enabled'], {fails});
  assert.throws(() => ensurePushKey(gcloud), /refused/);
  assert.deepEqual(made, [], 'a question that fails is no reason to make a key');
}

const errors = [];
console.error = (...words) => errors.push(words.join(' '));
for (const bad of [undefined, '', ' ', 'short', 'x'.repeat(44), 'A'.repeat(43)]) assert.equal(keysFrom(bad), null);
assert.ok(errors.length && !errors.some((words) => words.includes('short')), 'and a bad one is never repeated');
console.log('Passed the notification key: made once, never replaced, never shown');
