// The group parlay's calls: races for the same place, who may do what, betting it, and an account that is removed.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {GroupParlay, WeekOfGroupParlays} from '../../src/model/groupParlay.ts';
import type {PublicBet} from '../../src/model/visibility.ts';
import {addToGroupParlay, lockGroupParlay, takeBackGroupPick} from '../src/bets/groupParlay.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {removeAccount} from '../src/members/removeAccount.ts';
import {HOUR} from '../src/server.ts';
import {atOnce} from './support/crowding.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  codeOf,
  feeds,
  passTime,
  read,
  server,
  setSpread,
  slip,
  WEEK_ID,
} from './support/hub.ts';

const PEOPLE = ['ann', 'ben', 'cy', 'dee', 'eli', 'fay', 'gus'];
const GAMES = ['401', '402', '403', '404', '405', '406', '407'];
async function setUp() {
  await addWeek();
  await Promise.all(PEOPLE.map(addMember));
  for (const id of GAMES) {
    await addGame(id);
    setSpread(id);
  }
}
const pick = (gameId: string, more: Record<string, unknown> = {}) => ({
  marketId: gameId + ':spread',
  side: 'home',
  ...more,
});
const add = (memberId: string, gameId: string, groupParlayId: string | null) =>
  addToGroupParlay(server, memberId, pick(gameId, {groupParlayId}));
const stored = async () => (await read<WeekOfGroupParlays>('groupParlays/' + WEEK_ID))?.parlays ?? [];
/** ann's, with a pick each of the first `count` */
async function build(count: number): Promise<GroupParlay> {
  const {id} = (await add('ann', '401', null))!;
  for (let index = 1; index < count; index++) await add(PEOPLE[index], GAMES[index], id);
  return (await stored())[0];
}
const betOn = ({id, legs}: GroupParlay, more: Record<string, unknown> = {}) =>
  slip('401', {
    legs: legs.map(({marketId, side, line, price}) => ({marketId, side, seenLine: line, seenPrice: price})),
    groupParlayId: id,
    ...more,
  });

test('two people after the last place, and two after the same game: one of each gets it', async () => {
  await setUp();
  const {id} = await build(4);
  const sameGame = await atOnce(() => Promise.all(['eli', 'fay'].map((who) => codeOf(add(who, '405', id)))));
  const late = sameGame[0] === 'accepted' ? 'fay' : 'eli';
  assert.deepEqual(sameGame.sort(), ['accepted', 'groupGameTaken']);
  const lastPlace = await atOnce(() => Promise.all([codeOf(add('gus', '406', id)), codeOf(add(late, '407', id))]));
  assert.deepEqual(lastPlace.sort(), ['accepted', 'groupParlayLocked']);
  const [parlay] = await stored();
  assert.equal(new Set(parlay.legs.map(({gameId}) => gameId)).size, 6);
  assert.ok(parlay.lockedAt);
});

test('a crowd at the same moment waits its turn: nobody is told that something went wrong', async () => {
  await setUp();
  const crowd = Array.from({length: 12}, (_, index) => 'fan' + index);
  await Promise.all(crowd.map(addMember));
  const outcomes = await atOnce(() => Promise.all(crowd.map((who, index) => codeOf(add(who, GAMES[index % 7], null)))));
  assert.deepEqual([...new Set(outcomes)], ['accepted']);
  assert.equal((await stored()).length, 12);
});

test('a pick at the moment it locks is on it or refused, never half', async () => {
  await setUp();
  const {id} = await build(3);
  const [locking, adding] = await atOnce(() =>
    Promise.all([codeOf(lockGroupParlay(server, 'ann', {groupParlayId: id})), codeOf(add('dee', '404', id))]),
  );
  const [parlay] = await stored();
  assert.equal(locking, 'accepted');
  assert.ok(parlay.lockedAt);
  assert.equal(parlay.legs.length, adding === 'accepted' ? 4 : 3);
});

test('two starts at once make one, and only members make any', async () => {
  await setUp();
  const outcomes = await atOnce(() => Promise.all(['401', '402'].map((game) => codeOf(add('ann', game, null)))));
  assert.deepEqual(outcomes.sort(), ['accepted', 'groupParlayOpen']);
  assert.equal(await codeOf(add('stranger', '403', null)), 'notAMember');
  assert.equal((await stored()).length, 1);
});

test('the server reads the pick itself, and a prop costs no counted read', async () => {
  await setUp();
  for (const bad of [
    null,
    {},
    pick('401', {side: 'both'}),
    {marketId: '../x', side: 'home'},
    pick('401', {groupParlayId: 'a/b'}),
  ])
    assert.equal(await codeOf(addToGroupParlay(server, 'ann', bad)), 'invalid-argument', JSON.stringify(bad));
  assert.equal(await codeOf(add('ann', '499', null)), 'marketClosed', 'no such game');
  const market = {...feeds.markets.get('401')![0], id: '401:playerProp:p1:points:20.5', kind: 'playerProp'};
  const prop = {playerId: 'p1', playerName: 'Sam Carter', teamId: '1', stat: 'points'};
  const sides = [{id: 'x', side: 'over', line: 20.5, price: -115}];
  await server.firestore
    .doc('props/401')
    .set({gameId: '401', markets: [{...market, prop, selections: sides}], checkedAt: 1});
  const parlay = await addToGroupParlay(server, 'ann', {marketId: market.id, side: 'over'});
  assert.equal(parlay?.legs[0].label, 'Sam Carter 21+ Points');
  assert.equal(feeds.reads.props, 0);
});

test('a pick can be swapped and taken back until it is locked; a game called off takes its pick along', async () => {
  await setUp();
  const {id} = await build(4);
  assert.deepEqual(
    (await add('ben', '406', id))?.legs.map(({gameId}) => gameId),
    ['401', '406', '403', '404'],
  );
  assert.equal((await takeBackGroupPick(server, 'dee', {groupParlayId: id}))?.legs.length, 3);
  await addGame('403', {state: 'postponed'});
  assert.equal(await codeOf(lockGroupParlay(server, 'ann', {groupParlayId: id})), 'groupTooShort');
  const off = await add('dee', '404', id);
  assert.deepEqual(
    off?.legs.map(({memberId}) => memberId),
    ['ann', 'ben', 'dee'],
  );
  passTime(3 * HOUR);
  assert.equal(await codeOf(lockGroupParlay(server, 'ann', {groupParlayId: id})), 'groupParlayGone', 'its games began');
});

test('a locked one cannot be bet once a game on it is called off or has started', async () => {
  await setUp();
  const {id} = await build(3);
  const locked = (await lockGroupParlay(server, 'ann', {groupParlayId: id}))!;
  await addGame('402', {state: 'postponed'});
  assert.equal(await codeOf(placeBet(server, 'ann', betOn(locked))), 'marketSuspended');
  const rest = betOn({...locked, legs: locked.legs.filter(({gameId}) => gameId !== '402')});
  assert.equal(await codeOf(placeBet(server, 'ann', rest)), 'groupParlayGone', 'nor without that pick');
  await addGame('402');
  await addGame('403', {state: 'live'});
  setSpread('403');
  assert.equal(await codeOf(placeBet(server, 'ann', betOn(locked))), 'marketClosed');
});

test('those on it bet it once it is locked, as a parlay everyone can see but for the stake', async () => {
  await setUp();
  const open = await build(3);
  assert.equal(await codeOf(placeBet(server, 'ben', betOn(open))), 'groupParlayGone');
  const locked = (await lockGroupParlay(server, 'ann', {groupParlayId: open.id}))!;
  assert.equal(await codeOf(placeBet(server, 'dee', betOn(locked))), 'groupNotOn');
  assert.equal(await codeOf(placeBet(server, 'ben', betOn(locked, {groupParlayId: 'other'}))), 'groupParlayGone');
  assert.equal(await chipsOf('ben'), undefined, 'a refusal takes nothing');
  const bet = await placeBet(server, 'ben', betOn(locked));
  assert.deepEqual(bet.groupParlay, {id: open.id, pickedBy: ['ann', 'ben', 'cy']});
  assert.equal(await chipsOf('ben'), 900);
  const seen = await read<PublicBet>('publicBets/' + bet.id);
  assert.deepEqual([seen?.groupParlay?.id, seen?.stake, seen?.payout], [open.id, null, null]);
  const tail = slip('401', {legs: betOn(locked).legs, tailedBetId: bet.id});
  assert.equal((await placeBet(server, 'dee', tail)).tailedBetId, bet.id, 'anyone may tail it');
  assert.ok(!JSON.stringify(await stored()).includes('stake'));
});

test('an account that is removed leaves the open one, and its name leaves the locked one', async () => {
  await setUp();
  const {id} = await build(3);
  await lockGroupParlay(server, 'ann', {groupParlayId: id});
  await add('ben', '404', null);
  await add('ann', '405', (await stored())[1].id);
  await server.firestore.doc('usernames/ann').set({memberId: 'ann', username: 'ann'});
  await removeAccount(server, {deleteUser: async () => {}}, 'ann');
  const [locked, open] = await stored();
  assert.deepEqual(
    locked.legs.map(({memberId}) => memberId),
    ['', 'ben', 'cy'],
  );
  assert.deepEqual(
    open.legs.map(({memberId}) => memberId),
    ['ben'],
  );
});
