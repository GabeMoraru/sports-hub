// Placing bets: once, within the bankroll, at a price the server has just read, and seen by nobody too early.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Bet, FeedItem, Game} from '../../src/model/types.ts';
import {answerOddsChange, placeBet, shareBet} from '../src/bets/placeBet.ts';
import {findOverdueGames, revealBets, settleDueGames} from '../src/bets/settle.ts';
import type {PublicBet} from '../../src/model/visibility.ts';
import {HOUR, SECOND} from '../src/server.ts';
import {runWeeks, createWeekMemory} from '../src/weeks/runWeeks.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  codeOf,
  feeds,
  isLedgerRight,
  ledgerOf,
  MONDAY_NIGHT,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  slip,
  storedBet,
  THURSDAY,
} from './support/hub.ts';
import {atOnce} from './support/crowding.ts';

async function setUp() {
  await addWeek();
  await addMember('ann');
  await addMember('ben');
  await addGame('401');
  setSpread('401');
}

test('a bet takes its stake once, however often the request arrives', async () => {
  await setUp();
  const request = slip('401');
  const answers = await atOnce(() => Promise.all(Array.from({length: 4}, () => placeBet(server, 'ann', request))));
  answers.push(await placeBet(server, 'ann', request));
  assert.equal(new Set(answers.map(({id}) => id)).size, 1);
  assert.equal(answers[0].status, 'open');
  assert.equal(answers[0].payout, 190);
  assert.equal(await chipsOf('ann'), 900);
  assert.deepEqual((await ledgerOf('ann')).map(({kind}) => kind).sort(), ['stake', 'weeklyBankroll']);
  assert.ok(await isLedgerRight('ann'));
});

test('the answer and the public copy carry none of the server notes', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', slip('401', {isShared: true, pickReason: 'myTeam'}));
  for (const one of [bet, await read<Bet>('publicBets/' + bet.id)]) {
    assert.ok(one && !('revealAt' in one) && !('isUnsettled' in one));
    assert.equal(one.pickReason, 'myTeam', 'and the reason it was shared with');
  }
});

test('two bets at once cannot spend the same chips', async () => {
  await setUp();
  for (const id of ['402', '403', '404', '405', '406']) {
    await addGame(id);
    setSpread(id);
  }
  // 900 gone over other games, 100 left
  for (const id of ['401', '402', '403', '404']) await placeBet(server, 'ann', slip(id, {stake: 225}));
  const outcomes = await atOnce(() =>
    Promise.all(['405', '406'].map((id) => codeOf(placeBet(server, 'ann', slip(id, {stake: 75}))))),
  );
  assert.deepEqual(outcomes.sort(), ['accepted', 'notEnoughChips']);
  assert.equal(await chipsOf('ann'), 25);
  assert.ok(await isLedgerRight('ann'));
});

test('the per-game limit holds against simultaneous bets', async () => {
  await setUp();
  const outcomes = await atOnce(() =>
    Promise.all([1, 2, 3].map(() => codeOf(placeBet(server, 'ann', slip('401', {stake: 125}))))),
  );
  assert.deepEqual(outcomes.sort(), ['accepted', 'accepted', 'gameLimit']);
});

test('a price that moved: worse is refused with the new numbers, better is taken', async () => {
  await setUp();
  setSpread('401', -125);
  const refused = await placeBet(server, 'ann', slip('401')).catch((error) => error);
  assert.deepEqual(refused.details, {
    code: 'oddsChanged',
    marketId: '401:spread',
    legs: [{marketId: '401:spread', side: 'home', line: -3.5, price: -125, otherPrice: -110}],
  });
  setSpread('401', -110, {line: -4.5});
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'oddsChanged');
  assert.equal(await chipsOf('ann'), undefined);
  setSpread('401', 105);
  assert.equal((await placeBet(server, 'ann', slip('401'))).legs[0].price, 105);
});

test('a market that moves while the request is under way is read again', async () => {
  await setUp();
  feeds.duringOdds = () => {
    // the first read took so long that its price is no longer true
    feeds.duringOdds = null;
    setSpread('401', -140);
    passTime(20 * SECOND);
  };
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'oddsChanged');
  assert.equal(feeds.reads.gameOdds, 2);
});

test('a game that starts while the request is under way takes no pregame bet', async () => {
  await setUp();
  feeds.duringOdds = () => setClock(THURSDAY + 3 * HOUR);
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'marketClosed');
});

test('a locked market and a silent feed refuse the bet', async () => {
  await setUp();
  setSpread('401', -110, {status: 'suspended'});
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'marketSuspended');
  feeds.isDown = true;
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'marketSuspended');
});

test('someone without a profile is turned away before any feed is read', async () => {
  await setUp();
  assert.equal(await codeOf(placeBet(server, 'stranger', slip('401'))), 'notAMember');
  assert.equal(feeds.reads.gameOdds, 0);
});

test('malformed requests are refused', async () => {
  await setUp();
  const good = slip('401');
  for (const bad of [
    null,
    'x',
    {},
    {...good, requestId: '../../members/ann'},
    {...good, legs: [{...good.legs[0], marketId: '../games/401'}]},
    {...good, legs: [{...good.legs[0], side: 'both'}]},
    {...good, stake: '100'},
    {...good, tailedBetId: 'a/b'},
    {...good, isShared: true, pickReason: 'free text'},
  ])
    assert.equal(await codeOf(placeBet(server, 'ann', bad)), 'invalid-argument', JSON.stringify(bad));
  for (const stake of [-100, 0, 24, 25.5, NaN, Infinity])
    assert.equal(await codeOf(placeBet(server, 'ann', slip('401', {stake}))), 'stakeTooSmall', String(stake));
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401', {legs: []}))), 'tooManyLegs');
});

test('nobody touches another member’s bet', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', slip('401'));
  assert.equal(await codeOf(shareBet(server, 'ben', {betId: bet.id})), 'invalid-argument');
  assert.equal(await codeOf(answerOddsChange(server, 'ben', {betId: bet.id, accept: true})), 'invalid-argument');
  assert.equal((await storedBet(bet.id)).isShared, false);
});

test('others see a bet when shared or started, and its stake only once betting closes', async () => {
  await setUp();
  await addGame('402');
  setSpread('402');
  const hidden = await placeBet(server, 'ann', slip('401', {stake: 175}));
  const shared = await placeBet(server, 'ann', slip('402', {stake: 185}));
  assert.equal(await read('publicBets/' + hidden.id), undefined);
  await shareBet(server, 'ann', {betId: shared.id});
  await shareBet(server, 'ann', {betId: shared.id});

  const leaks = async () => {
    const seen = [];
    for (const name of ['publicBets', 'feed'])
      for (const found of (await server.firestore.collection(name).get()).docs) seen.push(JSON.stringify(found.data()));
    return seen.filter((text) => /\b(175|185|334|353)\b/.test(text));
  };
  const copy = await read<Bet>('publicBets/' + shared.id);
  assert.equal(copy?.stake, null);
  assert.equal(copy?.payout, null);
  assert.equal((await read<{kind: string}>(`feed/${shared.id}:sharedBet`))?.kind, 'sharedBet');

  // the start time alone is not enough: the game is late
  setClock(THURSDAY + 3 * HOUR + SECOND);
  await revealBets(server);
  assert.equal(await read('publicBets/' + hidden.id), undefined);
  await addGame('401', {state: 'live'});
  passTime(2 * 60 * SECOND);
  await revealBets(server);
  assert.equal((await read<Bet>('publicBets/' + hidden.id))?.stake, null);
  assert.deepEqual(await leaks(), []);

  setClock(MONDAY_NIGHT);
  await runWeeks(server, createWeekMemory());
  assert.equal((await read<Bet>('publicBets/' + hidden.id))?.stake, 175);
  assert.equal((await read<Bet>('publicBets/' + shared.id))?.stake, 185);
  assert.equal((await read<{status: string}>('weeks/s1-w1'))?.status, 'bettingClosed');
  assert.equal(await codeOf(placeBet(server, 'ann', slip('402'))), 'bettingClosed');
});

test('before betting closes nothing hints at a stake, a payout or an empty bankroll', async () => {
  await setUp();
  await addMember('cat');
  await addGame('402', {startsAt: MONDAY_NIGHT - HOUR});
  setSpread('402', 120);
  setSpread('401', 120);
  // ann loses everything on one bet, then bets for practice; ben wins big money at a short price
  const allIn = await placeBet(server, 'ann', slip('401', {stake: 1000, isAllIn: true}, {side: 'away', seenLine: 3.5}));
  const rich = await placeBet(server, 'ben', slip('401', {stake: 250, isShared: true}, {seenPrice: 120}));
  setClock(THURSDAY + 9 * HOUR);
  feeds.games.set('401', {...(feeds.games.get('401') as Game), state: 'final', homeScore: 110, awayScore: 100});
  await findOverdueGames(server);
  await settleDueGames(server);
  const practice = await placeBet(server, 'ann', slip('402', {isShared: true}, {seenPrice: 120}));
  assert.equal(practice.isPractice, true);
  assert.equal((await storedBet(allIn.id)).status, 'lost');

  const copy = async (id: string) => (await read<PublicBet>('publicBets/' + id)) as PublicBet;
  const kinds = async () =>
    (await server.firestore.collection('feed').get()).docs.map((found) => found.id.split('.').at(-1)?.split(':')[1]);
  for (const {id} of [allIn, rich, practice]) {
    const {stake, payout, isAllIn, isPractice} = await copy(id);
    assert.deepEqual([stake, payout, isAllIn, isPractice], [null, null, null, null]);
  }
  assert.deepEqual((await kinds()).sort(), ['sharedBet', 'sharedBet'], 'a practice bet is shared like any other');

  setClock(MONDAY_NIGHT);
  await runWeeks(server, createWeekMemory());
  assert.equal((await copy(allIn.id)).isAllIn, true);
  assert.equal((await copy(practice.id)).isPractice, true);
  assert.deepEqual((await kinds()).sort(), ['allIn', 'bust', 'sharedBet', 'sharedBet']);
  assert.equal((await read<FeedItem>(`feed/${allIn.id}:bust`))?.memberId, 'ann');
});
