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
import {atOnce} from './support/crowding.ts';

const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/x';
const join = (
  uid: string,
  username: unknown,
  {usePhoto = true, photoUrl = GOOGLE_PHOTO, maximum = 100, googleId = 'google-' + uid} = {},
) => createProfile(server, {uid, photoUrl, googleId}, {username, usePhoto}, maximum);

test('signing up makes a member with chips, once', async () => {
  await addWeek();
  const [member] = await atOnce(() => Promise.all([join('u1', 'Casey'), join('u1', 'Casey')]));
  assert.deepEqual([member.username, member.photoUrl, member.tier], ['Casey', GOOGLE_PHOTO, 'bronze']);
  assert.equal((await join('u1', 'Another')).username, 'Casey');
  assert.equal(await chipsOf('u1'), 1000);
  assert.ok(await isLedgerRight('u1'));
  assert.equal((await server.realtime.ref('members/u1').get()).val(), true);
  assert.equal((await read<FeedItem>('feed/joined:u1'))?.kind, 'memberJoined');
  assert.equal((await read<{count: number}>('server/memberCount'))?.count, 1);
});

test('two people never share a name, whatever its case', async () => {
  const outcomes = await atOnce(() => Promise.all([codeOf(join('u1', 'Casey')), codeOf(join('u2', 'cASEY'))]));
  assert.deepEqual(outcomes.sort(), ['accepted', 'usernameTaken']);
  for (const bad of ['ab', 'a b c', '../x', 'admin', undefined, 7, 'x'.repeat(17)])
    assert.equal(await codeOf(join('u3', bad)), 'usernameNotAllowed', String(bad));
});

test('a Google account that deletes its sign-in and comes back gets no second start', async () => {
  await addWeek();
  await join('u1', 'Casey', {googleId: '1234567890'});
  const again = () => join('u2', 'Robin', {googleId: '1234567890'});
  assert.equal(await codeOf(again()), 'alreadySignedUp');
  assert.equal((await read<{count: number}>('server/memberCount'))?.count, 1);
  const {docs} = await server.firestore.collection('identities').get();
  assert.match(docs[0].id, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(docs[0].data()).includes('1234567890'));
  const both = await atOnce(() =>
    Promise.all(['u3', 'u4'].map((uid) => codeOf(join(uid, 'new_' + uid, {googleId: '77'})))),
  );
  assert.deepEqual(both.sort(), ['accepted', 'alreadySignedUp']);
  assert.equal(await codeOf(join('u5', 'Sasha', {googleId: ''})), 'invalid-argument', 'only Google sign-ins');
  // the owner lets them back in
  await removeAccount(server, {deleteUser: async () => {}}, 'Casey');
  assert.equal(await codeOf(again()), 'accepted');
});

test('someone the owner keeps out cannot sign up again', async () => {
  await join('u1', 'Casey', {googleId: '1234567890'});
  await removeAccount(server, {deleteUser: async () => {}}, 'Casey', {isKeptOut: true});
  for (const uid of ['u1', 'u2'])
    assert.equal(await codeOf(join(uid, 'Robin', {googleId: '1234567890'})), 'alreadySignedUp', uid);
  assert.equal(await codeOf(join('u3', 'Casey')), 'accepted', 'the name is free');
});

test('a photo is Google’s or none', async () => {
  assert.equal((await join('u1', 'one', {usePhoto: false})).photoUrl, '');
  assert.equal((await join('u2', 'two', {photoUrl: 'https://tracker.example/a.png'})).photoUrl, '');
});

test('sign-ups stop at the limit, even at once', async () => {
  const outcomes = await atOnce(() =>
    Promise.all([1, 2, 3].map((n) => codeOf(join('u' + n, 'name' + n, {maximum: 2})))),
  );
  assert.deepEqual(outcomes.sort(), ['accepted', 'accepted', 'signUpsFull']);
});

test('two names that look the same on a screen are one name', async () => {
  await join('u1', 'Billy0');
  for (const same of ['BiIly0', 'Bil1y0', 'BILLYO'])
    assert.equal(await codeOf(join('u2', same)), 'usernameTaken', same);
  await join('u2', 'Robin');
  assert.equal(await codeOf(changeUsername(server, 'u2', {username: 'BiIlyo'})), 'usernameTaken');
  assert.equal(
    (await changeUsername(server, 'u1', {username: 'BillyO'})).username,
    'BillyO',
    'their own they may keep',
  );
});

test('a name changes once a week, and the old one stays theirs for 30 days', async () => {
  await join('u1', 'Casey');
  await join('u2', 'Robin');
  assert.equal(await codeOf(changeUsername(server, 'u1', {username: 'ROBIN'})), 'usernameTaken');
  assert.equal((await changeUsername(server, 'u1', {username: 'Jules'})).username, 'Jules');
  assert.equal(await codeOf(changeUsername(server, 'u1', {username: 'Sasha'})), 'usernameChangedRecently');
  for (const same of ['casey', 'Casey']) assert.equal(await codeOf(join('u3', same)), 'usernameTaken', 'just dropped');
  await assert.rejects(removeAccount(server, {deleteUser: async () => {}}, 'casey'), /Nobody is called casey/);
  passTime(8 * DAY);
  assert.equal((await changeUsername(server, 'u1', {username: 'JULES'})).username, 'JULES', 'its case may change too');
  assert.equal((await read<{memberId: string}>('usernames/jules'))?.memberId, 'u1');
  assert.equal(await codeOf(changeUsername(server, 'stranger', {username: 'Nobody1'})), 'notAMember');
  // back to a name dropped 16 days ago: still theirs, and theirs again
  passTime(8 * DAY);
  assert.equal((await changeUsername(server, 'u1', {username: 'Casey'})).username, 'Casey');
  assert.deepEqual(Object.keys((await read<object>('usernames/casey'))!).sort(), ['claimedAt', 'memberId']);
  passTime(29 * DAY);
  assert.equal(await codeOf(join('u3', 'JuIes')), 'usernameTaken', 'nor one that looks like it');
  passTime(DAY);
  assert.equal((await join('u3', 'JuIes')).username, 'JuIes');
  assert.equal(await read('usernames/jules'), undefined, 'the old claim is cleared away');
});

test('one reaction each, changed and taken back', async () => {
  await addMember('ann');
  await addMember('ben');
  const item = {id: 'f1', kind: 'bigWin', memberId: 'ann', betId: null, text: '', at: 1, reactions: {}};
  await server.firestore.doc('feed/f1').set(item);
  const reactions = async () => (await read<FeedItem>('feed/f1'))?.reactions;
  await atOnce(() => Promise.all(['ann', 'ben'].map((id) => react(server, id, {feedItemId: 'f1', reaction: 'fire'}))));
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
  const limit = createRateLimit({perMinute: 2, perDay: 100});
  limit('ann', 0);
  limit('ann', 1);
  assert.throws(() => limit('ann', 2), {callCode: 'tooManyRequests'});
  limit('ben', 2);
  limit('ann', MINUTE + 1);
});

test('a day has a limit too, and a crowd of strangers resets nobody', () => {
  const limit = createRateLimit({perMinute: 100, perDay: 3});
  for (let call = 0; call < 3; call++) limit('ann', call * MINUTE);
  for (let stranger = 0; stranger < 1500; stranger++) limit('stranger' + stranger, 3 * MINUTE);
  assert.throws(() => limit('ann', 4 * MINUTE), {callCode: 'tooManyRequests'});
  limit('ann', DAY + 1);
});

test('removing an account takes everything of theirs and nothing of others’', async () => {
  await addWeek();
  await join('u1', 'Casey');
  await join('u2', 'Robin');
  await addGame('401');
  setSpread('401');
  for (const id of ['u1', 'u2']) await placeBet(server, id, slip('401', {isShared: true}));
  for (const id of ['u1', 'u2']) await server.firestore.doc('history/' + id).set({memberId: id, seasons: {}});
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
  for (const name of ['bets', 'publicBets', 'ledger', 'feed', 'history']) {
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
