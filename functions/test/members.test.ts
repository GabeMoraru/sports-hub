// Signing up, names, reactions, rate limits and removing an account.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {FeedItem, Member} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {changeUsername, createProfile} from '../src/members/profile.ts';
import {react} from '../src/members/react.ts';
import {removeAccount} from '../src/members/removeAccount.ts';
import {createRateLimit} from '../src/rateLimit.ts';
import {DAY, MINUTE} from '../src/server.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  codeOf,
  isLedgerRight,
  passTime,
  read,
  server,
  setSpread,
  slip,
} from './support/hub.ts';

const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/x';
const join = (uid: string, username: unknown, {usePhoto = true, photoUrl = GOOGLE_PHOTO, maximum = 100} = {}) =>
  createProfile(server, {uid, photoUrl}, {username, usePhoto}, maximum);

test('signing up makes a member with chips, once', async () => {
  await addWeek();
  const [member] = await Promise.all([join('u1', 'Casey'), join('u1', 'Casey')]);
  assert.deepEqual([member.username, member.photoUrl, member.tier], ['Casey', GOOGLE_PHOTO, 'bronze']);
  assert.equal((await join('u1', 'Another')).username, 'Casey');
  assert.equal(await chipsOf('u1'), 1000);
  assert.ok(await isLedgerRight('u1'));
  assert.equal((await server.realtime.ref('members/u1').get()).val(), true);
  assert.equal((await read<FeedItem>('feed/joined:u1'))?.kind, 'memberJoined');
  assert.equal((await read<{count: number}>('server/memberCount'))?.count, 1);
});

test('two people never share a name, whatever its case', async () => {
  const outcomes = await Promise.all([codeOf(join('u1', 'Casey')), codeOf(join('u2', 'cASEY'))]);
  assert.deepEqual(outcomes.sort(), ['accepted', 'usernameTaken']);
  for (const bad of ['ab', 'a b c', '../x', 'admin', undefined, 7, 'x'.repeat(17)])
    assert.equal(await codeOf(join('u3', bad)), 'usernameNotAllowed', String(bad));
});

test('a photo is Google’s or none', async () => {
  assert.equal((await join('u1', 'one', {usePhoto: false})).photoUrl, '');
  assert.equal((await join('u2', 'two', {photoUrl: 'https://tracker.example/a.png'})).photoUrl, '');
});

test('sign-ups stop at the limit, even at once', async () => {
  const outcomes = await Promise.all([1, 2, 3].map((n) => codeOf(join('u' + n, 'name' + n, {maximum: 2}))));
  assert.deepEqual(outcomes.sort(), ['accepted', 'accepted', 'signUpsFull']);
});

test('a name changes once a week and frees the old one', async () => {
  await join('u1', 'Casey');
  await join('u2', 'Robin');
  assert.equal(await codeOf(changeUsername(server, 'u1', {username: 'ROBIN'})), 'usernameTaken');
  assert.equal((await changeUsername(server, 'u1', {username: 'Jules'})).username, 'Jules');
  assert.equal(await codeOf(changeUsername(server, 'u1', {username: 'Sasha'})), 'usernameChangedRecently');
  assert.equal((await join('u3', 'casey')).username, 'casey');
  passTime(8 * DAY);
  assert.equal((await changeUsername(server, 'u1', {username: 'JULES'})).username, 'JULES', 'its case may change too');
  assert.equal((await read<{memberId: string}>('usernames/jules'))?.memberId, 'u1');
  assert.equal(await codeOf(changeUsername(server, 'stranger', {username: 'Nobody1'})), 'notAMember');
});

test('one reaction each, changed and taken back', async () => {
  await addMember('ann');
  await addMember('ben');
  const item = {id: 'f1', kind: 'bigWin', memberId: 'ann', betId: null, text: '', at: 1, reactions: {}};
  await server.firestore.doc('feed/f1').set(item);
  const reactions = async () => (await read<FeedItem>('feed/f1'))?.reactions;
  await Promise.all(['ann', 'ben'].map((id) => react(server, id, {feedItemId: 'f1', reaction: 'fire'})));
  assert.deepEqual((await reactions())?.fire?.toSorted(), ['ann', 'ben']);
  await react(server, 'ann', {feedItemId: 'f1', reaction: 'skull'});
  assert.deepEqual(await reactions(), {fire: ['ben'], skull: ['ann']});
  await react(server, 'ann', {feedItemId: 'f1', reaction: null});
  assert.deepEqual(await reactions(), {fire: ['ben']});
  assert.equal(await codeOf(react(server, 'x', {feedItemId: 'f1', reaction: 'fire'})), 'notAMember');
  assert.equal(await codeOf(react(server, 'ann', {feedItemId: 'f1', reaction: 'rude'})), 'invalid-argument');
  assert.equal(await codeOf(react(server, 'ann', {feedItemId: 'a/b', reaction: 'fire'})), 'invalid-argument');
});

test('too many calls in a minute are refused, per person', () => {
  const limit = createRateLimit(2);
  limit('ann', 0);
  limit('ann', 1);
  assert.throws(() => limit('ann', 2), {callCode: 'tooManyRequests'});
  limit('ben', 2);
  limit('ann', MINUTE + 1);
});

test('removing an account takes everything of theirs and nothing of others’', async () => {
  await addWeek();
  await join('u1', 'Casey');
  await join('u2', 'Robin');
  await addGame('401');
  setSpread('401');
  for (const id of ['u1', 'u2']) await placeBet(server, id, slip('401', {isShared: true}));
  await server.firestore.doc('users/u1/docs/x').set({updatedAt: 1, j: '{}'});
  const deleted: string[] = [];
  const auth = {
    deleteUser: async (uid: string) => {
      deleted.push(uid);
    },
  };
  await removeAccount(server, auth, 'CASEY');
  await assert.rejects(removeAccount(server, auth, 'casey'), /Nobody/);
  assert.deepEqual(deleted, ['u1']);
  for (const name of ['bets', 'publicBets', 'ledger', 'feed']) {
    const {docs} = await server.firestore.collection(name).get();
    assert.ok(docs.length > 0 && docs.every((found) => found.data().memberId === 'u2'), name);
  }
  assert.equal(await read<Member>('members/u1'), undefined);
  assert.equal(await read('users/u1/docs/x'), undefined);
  assert.equal(await chipsOf('u1'), undefined);
  assert.equal((await server.realtime.ref('members/u1').get()).val(), null);
  assert.equal((await read<{count: number}>('server/memberCount'))?.count, 1);
  assert.equal(await chipsOf('u2'), 900);
});
