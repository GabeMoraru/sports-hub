// Grading: once, again when a score is corrected, never after the week is final.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {FeedItem, Game, Market} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {findOverdueGames, revealBets, settleDueGames} from '../src/bets/settle.ts';
import {createBoardMemory, refreshBoards} from '../src/lines/boards.ts';
import {HOUR, MINUTE, type StoredBet} from '../src/server.ts';
import type {Settlement} from '../src/bets/settlementDue.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  codeOf,
  feeds,
  isLedgerRight,
  ledgerOf,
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

const finish = (id: string, homeScore: number, awayScore: number, change: Partial<Game> = {}) =>
  feeds.games.set(id, {...(feeds.games.get(id) as Game), state: 'final', homeScore, awayScore, ...change});

/** the server's minutes, one after another, with its hourly search for overdue games */
async function watchFor(minutes: number) {
  for (let minute = 1; minute <= minutes; minute++) {
    passTime(MINUTE);
    if (minute % 15 === 0) await findOverdueGames(server);
    await settleDueGames(server);
  }
}

async function setUp() {
  await addWeek();
  await addMember('ann');
  await addGame('401');
  setSpread('401');
}

test('a finished game is found by the board, graded once, and corrected', async () => {
  await setUp();
  const memory = createBoardMemory();
  await refreshBoards(server, memory);
  const bet = await placeBet(server, 'ann', slip('401'));
  setClock(THURSDAY + 6 * HOUR);
  finish('401', 110, 100);
  await refreshBoards(server, memory);

  await atOnce(() => Promise.all([settleDueGames(server), settleDueGames(server)]));
  await settleDueGames(server);
  assert.equal((await storedBet(bet.id)).status, 'won');
  assert.equal(await chipsOf('ann'), 1090);
  assert.equal((await ledgerOf('ann')).length, 3);

  // looked at again with nothing new: nothing happens
  passTime(11 * MINUTE);
  await settleDueGames(server);
  assert.equal((await ledgerOf('ann')).length, 3);

  // the league takes seven points back
  finish('401', 103, 100);
  passTime(2 * HOUR);
  await settleDueGames(server);
  assert.equal((await storedBet(bet.id)).status, 'lost');
  assert.equal(await chipsOf('ann'), 900);
  const correction = (await ledgerOf('ann')).find(({kind}) => kind === 'correction');
  assert.deepEqual([correction?.id, correction?.chips], [bet.id + ':correction:1', -190]);

  // and gives them back
  finish('401', 110, 100);
  passTime(7 * HOUR);
  await settleDueGames(server);
  assert.equal(await chipsOf('ann'), 1090);
  assert.ok(await isLedgerRight('ann'));
  assert.equal((await read<Game>('games/401'))?.homeScore, 110);
});

test('a corrected result takes back what the feed said', async () => {
  await setUp();
  setSpread('401', 450);
  const bet = await placeBet(server, 'ann', slip('401', {}, {seenPrice: 450}));
  setClock(THURSDAY + 6 * HOUR);
  finish('401', 110, 100);
  await findOverdueGames(server);
  await settleDueGames(server);
  assert.equal(await read(`feed/${bet.id}:bigWin`), undefined, 'three hours after the start is not overdue yet');
  passTime(3 * HOUR);
  await findOverdueGames(server);
  await settleDueGames(server);
  const item = await read<FeedItem>(`feed/${bet.id}:bigWin`);
  assert.equal(item?.kind, 'bigWin');
  finish('401', 101, 100);
  passTime(2 * HOUR);
  await settleDueGames(server);
  assert.equal(await read(`feed/${bet.id}:bigWin`), undefined);
  assert.equal((await read<FeedItem>(`feed/${bet.id}:badBeat`))?.kind, undefined);
});

test('a canceled game gives the stake back', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', slip('401'));
  setClock(THURSDAY + 9 * HOUR);
  finish('401', 0, 0, {state: 'canceled', homeScore: null, awayScore: null});
  await findOverdueGames(server);
  await watchFor(50);
  assert.equal((await storedBet(bet.id)).status, 'open', 'it may be back on');
  await watchFor(20);
  assert.equal((await storedBet(bet.id)).status, 'void');
  assert.equal(await chipsOf('ann'), 1000);
});

test('a game called off by mistake, or in turns, voids nothing until it stays off for an hour', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', slip('401'));
  setClock(THURSDAY + 9 * HOUR);
  const callOff = (state: Game['state']) => finish('401', 0, 0, {state, homeScore: null, awayScore: null});
  callOff('postponed');
  await findOverdueGames(server);
  await watchFor(40);
  callOff('live');
  await watchFor(20);
  callOff('postponed');
  await watchFor(45);
  callOff('canceled');
  await watchFor(45);
  assert.equal((await storedBet(bet.id)).status, 'open');
  finish('401', 110, 100);
  await watchFor(20);
  assert.equal((await storedBet(bet.id)).status, 'won');
  // and a graded bet is not undone by a passing "postponed" either
  callOff('postponed');
  passTime(2 * HOUR);
  await settleDueGames(server);
  assert.equal((await storedBet(bet.id)).status, 'won');
});

test('a postponed game takes no bets from the moment it is known', async () => {
  await setUp();
  const memory = createBoardMemory();
  await refreshBoards(server, memory);
  feeds.games.set('401', {...(feeds.games.get('401') as Game), state: 'postponed'});
  passTime(6 * MINUTE);
  await refreshBoards(server, memory);
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'marketSuspended');
  feeds.games.set('401', {...(feeds.games.get('401') as Game), state: 'scheduled'});
  passTime(31 * MINUTE);
  await refreshBoards(server, memory);
  assert.equal(await codeOf(placeBet(server, 'ann', slip('401'))), 'accepted');
});

test('a prop waits for the final box score; a player who sat out gives the stake back', async () => {
  await setUp();
  const prop = (playerId: string): Market => {
    const id = `401:playerProp:${playerId}:points:20.5`;
    return {
      id,
      gameId: '401',
      kind: 'playerProp',
      phase: 'pregame',
      status: 'open',
      selections: [{id: id + ':over', side: 'over', line: 20.5, price: -110}],
      prop: {playerId, playerName: 'Player ' + playerId, teamId: '1', stat: 'points'},
      checkedAt: 0,
      movedAt: 0,
    };
  };
  feeds.props.set('401', [prop('7'), prop('8')]);
  const place = (playerId: string) =>
    placeBet(server, 'ann', slip('401', {}, {marketId: prop(playerId).id, side: 'over', seenLine: 20.5}));
  const played = await place('7');
  const satOut = await place('8');
  setClock(THURSDAY + 9 * HOUR);
  finish('401', 110, 100);
  await findOverdueGames(server);
  await settleDueGames(server);
  assert.equal((await storedBet(played.id)).status, 'open');
  feeds.boxScores.set('401', {7: {played: true, stats: {points: 31}}});
  passTime(3 * MINUTE);
  await settleDueGames(server);
  assert.equal((await storedBet(played.id)).status, 'won');
  assert.equal((await storedBet(played.id)).legs[0].statValue, 31, 'the number stays with the bet');
  assert.equal((await storedBet(satOut.id)).status, 'void');
  assert.ok(!('statValue' in (await storedBet(satOut.id)).legs[0]));
  assert.equal(await chipsOf('ann'), 1090);
});

test('a same game parlay is priced by the server, stored once under its game, and falls back to the leg that is left', async () => {
  await setUp();
  setSpread('401', -110, {line: -3});
  const id = '401:total';
  const total: Market = {
    id,
    gameId: '401',
    kind: 'total',
    phase: 'pregame',
    status: 'open',
    selections: [
      {id: id + ':over', side: 'over', line: 200.5, price: -110},
      {id: id + ':under', side: 'under', line: 200.5, price: -110},
    ],
    prop: null,
    checkedAt: 0,
    movedAt: 0,
  };
  feeds.markets.set('401', [...(feeds.markets.get('401') ?? []), total]);
  const request = (seenSameGamePrice?: number) => {
    const base = slip('401', {seenSameGamePrice}, {seenLine: -3});
    return {...base, legs: [...base.legs, {marketId: id, side: 'over', seenLine: 200.5, seenPrice: -110}]};
  };
  // two bets at a price nobody offers, and by a phone that cannot say what it showed
  for (const seen of [264 * 2, undefined])
    assert.equal(await codeOf(placeBet(server, 'ann', request(seen))), 'oddsChanged');
  const bet = await placeBet(server, 'ann', request(100));
  const price = bet.sameGamePrice!;
  assert.ok(price > 100 && price <= 264, `${price}`);
  assert.equal(bet.payout, 200 + price - 100);
  assert.deepEqual((await read<StoredBet>('bets/' + bet.id))?.gameIds, ['401']);
  assert.equal(await chipsOf('ann'), 900);
  setClock(THURSDAY + 9 * HOUR);
  // by exactly three: the spread pushes
  finish('401', 103, 100);
  await findOverdueGames(server);
  await settleDueGames(server);
  const settled = await storedBet(bet.id);
  assert.deepEqual([settled.status, settled.payout, settled.sameGamePrice], ['won', 190, price]);
  assert.equal(await chipsOf('ann'), 1090);
});

test('a baseball game cut short voids what it left undecided, after an hour of saying so', async () => {
  await setUp();
  const spread = await placeBet(server, 'ann', slip('401'));
  setClock(THURSDAY + 9 * HOUR);
  finish('401', 9, 0, {isShortened: true});
  await findOverdueGames(server);
  await watchFor(50);
  assert.equal((await storedBet(spread.id)).status, 'open', 'the feed may still correct itself');
  await watchFor(20);
  assert.equal((await storedBet(spread.id)).status, 'void');
  assert.equal((await read<Game>('games/401'))?.isShortened, true);
  // a void is final, and settling again writes nothing
  finish('401', 9, 0, {isShortened: undefined});
  const entries = (await ledgerOf('ann')).length;
  passTime(7 * HOUR);
  await settleDueGames(server);
  assert.equal((await storedBet(spread.id)).status, 'void');
  assert.equal((await ledgerOf('ann')).length, entries);
  assert.equal(await chipsOf('ann'), 1000);
});

test('plays that cannot be read hold up only the live bets on that game', async () => {
  await setUp();
  const pregame = await placeBet(server, 'ann', slip('401'));
  await addGame('401', {state: 'live', startsAt: THURSDAY - HOUR, homeScore: 1, awayScore: 0});
  setSpread('401', -110, {live: true});
  const live = await placeBet(server, 'ann', slip('401', {stake: 50}, {marketId: '401:spread:live'}));
  await server.firestore.doc('bets/' + live.id).update({status: 'open', acceptedAt: server.now()});
  setClock(THURSDAY + 9 * HOUR);
  finish('401', 110, 100);
  feeds.brokenPlays.add('401');
  await findOverdueGames(server);
  await settleDueGames(server);
  assert.equal((await storedBet(pregame.id)).status, 'won');
  assert.equal((await storedBet(live.id)).status, 'open');
  feeds.brokenPlays.clear();
  await watchFor(6);
  assert.equal((await storedBet(live.id)).status, 'won', 'and is asked for again');
});

test('nothing changes once the week is final', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', slip('401'));
  await addWeek({status: 'final'});
  setClock(THURSDAY + 9 * HOUR);
  finish('401', 110, 100);
  await findOverdueGames(server);
  await settleDueGames(server);
  assert.equal((await storedBet(bet.id)).status, 'open');
});

test('a game that never gets a box score is asked for less and less, and dropped with the week', async () => {
  await setUp();
  const id = '401:playerProp:7:points:20.5';
  const prop: Market = {
    id,
    gameId: '401',
    kind: 'playerProp',
    phase: 'pregame',
    status: 'open',
    selections: [{id: id + ':over', side: 'over', line: 20.5, price: -110}],
    prop: {playerId: '7', playerName: 'Player 7', teamId: '1', stat: 'points'},
    checkedAt: 0,
    movedAt: 0,
  };
  feeds.props.set('401', [prop]);
  await placeBet(server, 'ann', slip('401', {}, {marketId: id, side: 'over', seenLine: 20.5}));
  setClock(THURSDAY + 9 * HOUR);
  finish('401', 110, 100);
  await findOverdueGames(server);
  const before = feeds.reads.scoreboard;
  for (let minute = 0; minute < 6 * 60; minute++, passTime(MINUTE)) await settleDueGames(server);
  assert.ok(feeds.reads.scoreboard - before < 15, `${feeds.reads.scoreboard - before} reads in six hours`);
  await addWeek({status: 'final'});
  passTime(2 * HOUR);
  await settleDueGames(server);
  assert.equal(await read<Settlement>('settlements/401'), undefined);
});

test('a bet on a canceled game is not looked at again every two minutes', async () => {
  await setUp();
  const bet = await placeBet(server, 'ann', slip('401'));
  await addGame('401', {state: 'canceled'});
  setClock(THURSDAY + 4 * HOUR);
  await revealBets(server);
  const {revealAt} = (await storedBet(bet.id)) as StoredBet;
  assert.ok(revealAt >= server.now() + HOUR);
});
