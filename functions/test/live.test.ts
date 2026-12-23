// The live poller, the hold on live bets and the past-posting audit.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {LIVE_HOLD_MS} from '../../src/model/liveHold.ts';
import type {Game, Market} from '../../src/model/types.ts';
import {answerOddsChange, placeBet} from '../src/bets/placeBet.ts';
import {auditLiveBets} from '../src/bets/settle.ts';
import {holdLease} from '../src/live/lease.ts';
import {forgetOldLiveGames, pollLive, type LiveNode} from '../src/live/poll.ts';
import {DAY, HOUR, MINUTE, SECOND, type StoredBet} from '../src/server.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  codeOf,
  feeds,
  isLedgerRight,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  slip,
  storedBet,
  THURSDAY,
} from './support/hub.ts';

const TIP_OFF = THURSDAY + 3 * HOUR;
const START = TIP_OFF + HOUR;
const live = {line: -3.5, live: true};
const liveSlip = (change = {}) => slip('401', {stake: 50, ...change}, {marketId: '401:spread:live'});
const play = (at: number, homeScore: number) => ({
  id: 'p' + at,
  at,
  isScoring: true,
  homeScore,
  awayScore: 0,
  text: '',
});

async function setUp() {
  await addWeek();
  await addMember('ann');
  await addGame('401', {startsAt: TIP_OFF, state: 'live', homeScore: 40, awayScore: 38, clockLabel: 'Q2 4:12'});
  setSpread('401', -110, live);
  setClock(START);
}
const watch = (gameId = '401', memberId = 'ann') => server.realtime.ref(`watching/${gameId}/${memberId}`).set(true);
const node = async () => (await server.realtime.ref('live/401').get()).val() as LiveNode;

test('with nobody watching a run leaves without reading anything', async () => {
  await setUp();
  assert.equal(await pollLive(server, 'a'), 'idle');
  assert.deepEqual(feeds.reads, {scoreboard: 0, gameOdds: 0, props: 0, playerStats: 0});
  assert.equal((await server.realtime.ref('server/pollerLease').get()).val(), null);
});

test('a watched game is read about every ten seconds for a minute, and only changes are written', async () => {
  await setUp();
  await watch();
  assert.equal(await pollLive(server, 'a'), 'done');
  assert.equal(feeds.reads.gameOdds, 6);
  assert.equal(feeds.reads.scoreboard, 6);
  const stored = await node();
  assert.equal(stored.game.homeScore, 40);
  assert.equal(stored.markets[0].movedAt, START, 'the line has not moved since it was first read');
  assert.ok(stored.markets[0].checkedAt === START, 'and an unchanged market is not written again');
  assert.equal(stored.checkedAt, START + 50 * SECOND);
  assert.equal((await server.realtime.ref('server/pollerLease').get()).val(), null, 'the lease is given back');
});

test('a live game is forgotten a day after it was last read, and only then', async () => {
  await setUp();
  await watch();
  await pollLive(server, 'a');
  await server.realtime.ref('live/402').set({gameId: '402', checkedAt: server.now() - 23 * HOUR});
  passTime(2 * HOUR);
  await forgetOldLiveGames(server);
  assert.deepEqual(Object.keys((await server.realtime.ref('live').get()).val() as object), ['401']);
  passTime(DAY);
  await forgetOldLiveGames(server);
  assert.equal((await server.realtime.ref('live').get()).val(), null);
});

test('watching a game that is not being played reads nothing', async () => {
  await setUp();
  await addGame('402');
  await watch('402');
  await watch('999');
  assert.equal(await pollLive(server, 'a'), 'idle');
  assert.equal(feeds.reads.gameOdds, 0);
});

test('two pollers never run at once, and a crashed one is replaced', async () => {
  await setUp();
  await watch();
  assert.ok(await holdLease(server, 'other'));
  assert.equal(await holdLease(server, 'a'), false);
  const [one, two] = await Promise.all(['b', 'c'].map((holder) => holdLease(server, holder)));
  assert.ok(!one && !two);
  // "other" is still at work after the waiting time
  const renewing = {
    ...server,
    sleep: async (ms: number) => (await server.sleep(ms), void (await holdLease(server, 'other'))),
  };
  assert.equal(await pollLive(renewing, 'a'), 'busy');
  assert.equal(feeds.reads.gameOdds, 0);
  // it crashed: its lease runs out
  passTime(26 * SECOND);
  assert.equal(await pollLive(server, 'a'), 'done');
});

test('a live bet is pending for its hold, then stands at the fresh price', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', liveSlip());
  assert.equal(bet.status, 'pending');
  assert.equal(await chipsOf('ann'), 950);
  assert.equal(await read('publicBets/' + bet.id), undefined, 'a held bet is nobody else’s business');
  setSpread('401', 100, live);
  // no one is watching: the bet itself brings the poller
  await pollLive(server, 'a');
  const stored = (await storedBet(bet.id)) as StoredBet;
  assert.equal(stored.status, 'open');
  assert.equal(stored.legs[0].price, 100);
  assert.ok((stored.acceptedAt ?? 0) >= START + LIVE_HOLD_MS.nba);
  assert.ok(await read('publicBets/' + bet.id));
});

test('a worse price asks the bettor; walking away returns the stake', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', liveSlip());
  setSpread('401', -130, live);
  feeds.duringOdds = null;
  const once = {...server, sleep: async (ms: number) => server.sleep(ms)};
  // stop the run as soon as the offer is made
  let isAnswered = false;
  once.sleep = async (ms) => {
    await server.sleep(ms);
    const now = await storedBet(bet.id);
    if (now.status !== 'oddsChanged' || isAnswered) return;
    isAnswered = true;
    assert.equal(now.offeredPrice, -130);
    const accepted = await answerOddsChange(server, 'ann', {betId: bet.id, accept: true});
    assert.equal(accepted.status, 'pending');
  };
  await pollLive(once, 'a');
  await pollLive(server, 'b');
  assert.ok(isAnswered);
  assert.equal((await storedBet(bet.id)).status, 'open');
  assert.equal((await storedBet(bet.id)).legs[0].price, -130);

  const second = await placeBet(server, 'ann', liveSlip({}));
  assert.equal(second.status, 'pending');
});

test('an unanswered offer runs out and the stake comes back', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', liveSlip());
  setSpread('401', -130, live);
  await pollLive(server, 'a');
  await pollLive(server, 'b');
  assert.equal((await storedBet(bet.id)).status, 'rejected');
  assert.equal(await chipsOf('ann'), 1000);
  assert.ok(await isLedgerRight('ann'));
  assert.equal(await read('publicBets/' + bet.id), undefined);
});

test('a market locked at the end of the hold turns the bet away', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', liveSlip());
  setSpread('401', -110, {...live, status: 'suspended'});
  await pollLive(server, 'a');
  assert.equal((await storedBet(bet.id)).status, 'rejected');
  assert.equal(await chipsOf('ann'), 1000);
});

test('a bet placed after a score its price had not noticed is void; one before it stands', async () => {
  await setUp();
  await watch();
  await pollLive(server, 'a');
  const scoredAt = server.now() + 5 * SECOND;
  const before = await placeBet(server, 'ann', liveSlip());
  setClock(scoredAt + 2 * SECOND);
  const after = await placeBet(server, 'ann', liveSlip());
  await pollLive(server, 'b');
  for (const {id} of [before, after]) assert.equal((await storedBet(id)).status, 'open');
  feeds.plays.set('401', [play(scoredAt, 42)]);
  await auditLiveBets(server);
  assert.equal((await storedBet(after.id)).status, 'open', 'the play-by-play gets time to catch up');
  passTime(6 * MINUTE);
  await auditLiveBets(server);
  assert.equal((await storedBet(before.id)).status, 'open');
  assert.equal((await storedBet(after.id)).status, 'void');
  assert.equal((await storedBet(after.id)).legs[0].isPastPosted, true, 'so that it never helps a week count');
  assert.equal(await chipsOf('ann'), 950);
  assert.equal(((await storedBet(before.id)) as StoredBet).auditAt, null);
});

test('the end of a game closes its markets and asks for grading', async () => {
  await setUp();
  await watch();
  feeds.games.set('401', {...(feeds.games.get('401') as Game), state: 'final', homeScore: 110, awayScore: 100});
  await pollLive(server, 'a');
  assert.deepEqual(
    (await node()).markets.map(({status}) => status),
    ['closed'],
  );
  assert.equal((await read<Game>('games/401'))?.state, 'final');
  assert.ok(await read('settlements/401'));
  assert.equal(await codeOf(placeBet(server, 'ann', liveSlip())), 'marketClosed');
});

test('a game suspended by the league locks its markets at once and turns held bets away', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', liveSlip());
  passTime(31 * SECOND);
  feeds.games.set('401', {...(feeds.games.get('401') as Game), state: 'postponed'});
  await pollLive(server, 'a');
  assert.equal((await node()).markets[0].status, 'suspended');
  assert.equal((await storedBet(bet.id)).status, 'rejected');
  assert.equal(await codeOf(placeBet(server, 'ann', liveSlip())), 'marketSuspended');
});

test('nobody calls a held bet off by using up the prop reads', async () => {
  await setUp();
  const propOf = (gameId: string): Market => {
    const id = gameId + ':playerProp:7:passingYards:250.5';
    const sides = ['over', 'under'] as const;
    const selections = sides.map((side) => ({id: `${id}:${side}`, side, line: 250.5, price: -110}));
    const prop = {playerId: '7', playerName: 'Player Seven', teamId: '1', stat: 'passingYards' as const};
    const times = {checkedAt: 0, movedAt: 0};
    return {id, gameId, kind: 'playerProp', phase: 'pregame', status: 'open', selections, prop, ...times};
  };
  for (const id of ['601', '602']) {
    await addGame(id, {league: 'nfl', startsAt: START + 6 * HOUR});
    feeds.props.set(id, [propOf(id)]);
  }
  const leg = (id: string) => ({marketId: propOf(id).id, side: 'over', seenLine: 250.5, seenPrice: -110});
  await placeBet(server, 'ann', slip('601', {stake: 25, legs: [leg('601')]}));
  const today = Math.floor(server.now() / DAY);
  await server.firestore.doc('server/sgoBudget').update({members: {day: today, reads: {ann: {bet: 19}}}});
  // the copy is fresh enough now, and will not be at the end of the hold
  passTime(160 * SECOND);
  const held = await placeBet(server, 'ann', liveSlip({legs: [liveSlip().legs[0], leg('601')]}));
  passTime(15 * SECOND);
  await placeBet(server, 'ann', slip('602', {stake: 25, legs: [leg('602')]}));
  passTime(20 * SECOND);
  await pollLive(server, 'a');
  assert.equal((await storedBet(held.id)).status, 'open');
});

test('a feed that is down leaves the game as it was and the bet waiting', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', liveSlip());
  feeds.isDown = true;
  await pollLive(server, 'a');
  assert.equal((await storedBet(bet.id)).status, 'pending');
  await pollLive(server, 'b');
  await pollLive(server, 'c');
  await pollLive(server, 'd');
  assert.equal((await storedBet(bet.id)).status, 'rejected', 'but not for ever');
  assert.equal(await chipsOf('ann'), 1000);
});

test('a member who watches thousands of made-up games costs one small read and hides nobody', async () => {
  await setUp();
  await server.realtime
    .ref('watching')
    .set(Object.fromEntries(Array.from({length: 3000}, (_, index) => [String(100 + index), {ben: true}])));
  await watch();
  const asked: string[] = [];
  const counting = new Proxy(server.realtime, {
    get: (target, name) =>
      name === 'ref' ? (path: string) => (asked.push(path), target.ref(path)) : Reflect.get(target, name),
  });
  assert.equal(await pollLive({...server, realtime: counting}, 'a'), 'done');
  assert.equal(feeds.reads.gameOdds, 6);
  assert.ok(!asked.includes('watching'), 'the whole list is never downloaded');
});

test('not telling the server that one is watching is no way around the past-posting check', async () => {
  await setUp();
  const scoredAt = START + SECOND;
  setClock(scoredAt + 2 * SECOND);
  const bet = await placeBet(server, 'ann', liveSlip());
  // the poller sees this game for the first time at the end of the hold: the line never moved
  // reading takes a moment, which is no sign of a move
  feeds.duringOdds = () => passTime(SECOND);
  passTime(35 * SECOND);
  await pollLive(server, 'a');
  assert.equal((await storedBet(bet.id)).status, 'open');
  feeds.plays.set('401', [play(scoredAt, 42)]);
  passTime(6 * MINUTE);
  await auditLiveBets(server);
  assert.equal((await storedBet(bet.id)).status, 'void');
});

test('a line that moved during an unwatched hold had noticed the score', async () => {
  await setUp();
  const scoredAt = START + SECOND;
  setClock(scoredAt + 2 * SECOND);
  const bet = await placeBet(server, 'ann', liveSlip());
  setSpread('401', 105, live);
  passTime(35 * SECOND);
  await pollLive(server, 'a');
  feeds.plays.set('401', [play(scoredAt, 42)]);
  passTime(6 * MINUTE);
  await auditLiveBets(server);
  assert.equal((await storedBet(bet.id)).status, 'open');
});

test('one game without a play-by-play does not stop the check of the others', async () => {
  await setUp();
  await addGame('402', {startsAt: TIP_OFF, state: 'live', homeScore: 1, awayScore: 0});
  setSpread('402', -110, live);
  const scoredAt = START + SECOND;
  setClock(scoredAt + 2 * SECOND);
  const stuck = await placeBet(server, 'ann', slip('402', {stake: 50}, {marketId: '402:spread:live'}));
  const late = await placeBet(server, 'ann', liveSlip());
  await pollLive(server, 'a');
  feeds.brokenPlays.add('402');
  feeds.plays.set('401', [play(scoredAt, 42)]);
  passTime(6 * MINUTE);
  await auditLiveBets(server);
  assert.equal((await storedBet(late.id)).status, 'void');
  assert.equal((await storedBet(stuck.id)).status, 'open');
  assert.ok((((await storedBet(stuck.id)) as StoredBet).auditAt ?? 0) > server.now(), 'and is tried again later');
});
