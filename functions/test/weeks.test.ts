// The week's clock: opening, closing, finishing, a crash in the middle, and a whole season to its champion.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Game, Member, WeekResult} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {findOverdueGames, settleDueGames} from '../src/bets/settle.ts';
import {HOUR, MINUTE, type Server, type StoredWeek} from '../src/server.ts';
import type {StoredSeason} from '../src/weeks/finalizeWeek.ts';
import {createWeekMemory, runWeeks} from '../src/weeks/runWeeks.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  feeds,
  isLedgerRight,
  ledgerOf,
  MONDAY_NIGHT,
  NEXT_TUESDAY,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  slip,
  storedBet,
  THURSDAY,
} from './support/hub.ts';

const run = (hub: Server = server) => runWeeks(hub, createWeekMemory());
const week = (id = 's1-w1') => read<StoredWeek>('weeks/' + id);
const season = (id = 's1') => read<StoredSeason>('seasons/' + id);

test('the first week opens with chips for everyone and closes at Monday’s first game', async () => {
  await addMember('ann');
  await addMember('ben');
  await addGame('500', {startsAt: MONDAY_NIGHT, league: 'nfl'});
  await run();
  await run();
  const opened = await week();
  assert.equal(opened?.bettingClosesAt, MONDAY_NIGHT);
  assert.equal(opened?.finalizesAt, NEXT_TUESDAY);
  assert.equal(opened?.status, 'open');
  assert.equal(await chipsOf('ann'), 1000);
  assert.equal(await chipsOf('ben'), 1000);
  assert.ok(await season());
  assert.equal((await ledgerOf('ann')).length, 1);
});

test('the closing time follows a schedule that becomes known later, never a feed that is down', async () => {
  feeds.isDown = true;
  await run();
  assert.equal((await week())?.bettingClosesAt, NEXT_TUESDAY);
  feeds.isDown = false;
  await addGame('500', {startsAt: MONDAY_NIGHT, league: 'nfl'});
  await addGame('499', {startsAt: MONDAY_NIGHT - 24 * HOUR, league: 'nfl'});
  passTime(MINUTE);
  await run();
  assert.equal((await week())?.bettingClosesAt, MONDAY_NIGHT);
  assert.equal((await week())?.boostedGameId, '499', 'Sunday night’s game');
});

test('a season does not start on a Monday night', async () => {
  await addGame('500', {startsAt: MONDAY_NIGHT, league: 'nfl', state: 'live'});
  setClock(MONDAY_NIGHT + HOUR);
  await run();
  assert.equal(await week(), undefined);
  setClock(NEXT_TUESDAY + MINUTE);
  await run();
  assert.equal((await week())?.status, 'open');
});

/** two members, five bets each: ann wins hers, ben loses his */
async function playedWeek() {
  await addWeek();
  await addMember('ann');
  await addMember('ben');
  for (const id of ['401', '402', '403', '404', '405']) {
    await addGame(id, {homeScore: null});
    setSpread(id);
    await placeBet(server, 'ann', slip(id, {stake: 150}));
    await placeBet(server, 'ben', slip(id, {stake: 150}, {side: 'away', seenLine: 3.5}));
  }
  setClock(THURSDAY + 10 * HOUR);
  for (const game of feeds.games.values())
    feeds.games.set(game.id, {...game, state: 'final', homeScore: 110, awayScore: 100});
  await findOverdueGames(server);
  await settleDueGames(server);
}
const outcome = async () => ({
  results: (await week())?.results?.toSorted((a, b) => (a.memberId < b.memberId ? -1 : 1)),
  season: await season(),
  ann: await chipsOf('ann'),
  ben: await chipsOf('ben'),
});

test('Tuesday’s results, standings, records and news', async () => {
  await playedWeek();
  // one bet on a game that never finishes
  await addGame('406', {startsAt: MONDAY_NIGHT - HOUR});
  setSpread('406');
  await placeBet(server, 'ann', slip('406'));
  setClock(NEXT_TUESDAY - HOUR);
  await findOverdueGames(server);
  await settleDueGames(server);
  setClock(NEXT_TUESDAY + MINUTE);
  await run();
  const {results, season: after} = await outcome();
  assert.deepEqual(
    results?.map(({profit, wins, losses, isCounted, settledBets}: WeekResult) => [
      profit,
      wins,
      losses,
      isCounted,
      settledBets,
    ]),
    [
      [680, 1, 0, true, 5],
      [-750, 0, 1, true, 5],
    ],
  );
  assert.deepEqual(
    after?.standings.map(({memberId, rank}) => [memberId, rank]),
    [
      ['ann', 1],
      ['ben', 2],
    ],
  );
  assert.deepEqual(after?.headToHead[0], {memberId: 'ann', opponentId: 'ben', wins: 1, losses: 0, ties: 0});
  assert.equal((await read<{text: string}>('feed/s1-w1:weeklyWinner'))?.text, 'won the week with +680 chips');
  assert.equal((await week())?.status, 'final');
  assert.equal((await week('s1-w2'))?.status, 'open');
  assert.equal(await chipsOf('ann', 's1-w2'), 1000);
  assert.ok(await isLedgerRight('ann'));
});

test('a week close that crashes at any step ends the same when run again', async () => {
  await playedWeek();
  const {firestore} = server;
  const everything = async () => {
    const found = [];
    for (const collection of await firestore.listCollections()) found.push(...(await collection.get()).docs);
    for (const id of ['ann', 'ben']) found.push(await firestore.doc('weeks/s1-w1/bankrolls/' + id).get());
    return found;
  };
  const snapshot = await everything();
  const restore = async () => {
    const batch = firestore.batch();
    const kept = new Set(snapshot.map(({ref}) => ref.path));
    for (const {ref} of await everything()) if (!kept.has(ref.path)) batch.delete(ref);
    for (const id of ['ann', 'ben']) batch.delete(firestore.doc('weeks/s1-w2/bankrolls/' + id));
    for (const one of snapshot) batch.set(one.ref, one.data() ?? {});
    await batch.commit();
  };
  setClock(NEXT_TUESDAY + MINUTE);
  await run();
  const expected = JSON.stringify(await outcome());

  for (let crashAt = 1; crashAt < 80; crashAt++) {
    await restore();
    // the clock is asked before nearly every write: it fails once, a step later each time
    let calls = 0;
    const crashing: Server = {
      ...server,
      now: () => {
        if (++calls === crashAt) throw new Error('crashed');
        return server.now();
      },
    };
    const hasCrashed = await run(crashing).then(
      () => false,
      () => true,
    );
    if (!hasCrashed) {
      assert.ok(crashAt > 5, `the close has more steps than ${crashAt}`);
      return;
    }
    await run();
    await run();
    assert.equal(JSON.stringify(await outcome()), expected, 'crashed at step ' + crashAt);
    assert.equal((await week('s1-w2'))?.status, 'open');
    assert.equal(await chipsOf('ben', 's1-w2'), 1000);
  }
  assert.fail('the close never got through');
});

test('results wait a while for a finished game that could not be graded', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('401');
  setSpread('401');
  await placeBet(server, 'ann', slip('401'));
  await addGame('401', {state: 'final', homeScore: 110, awayScore: 100});
  setClock(NEXT_TUESDAY + MINUTE);
  await run();
  assert.equal((await week())?.status, 'bettingClosed');
  await findOverdueGames(server);
  await settleDueGames(server);
  await run();
  assert.equal((await week())?.status, 'final');
  assert.equal(await chipsOf('ann'), 1090);
});

test('a season runs to its champion, moves the tiers and starts the next', async () => {
  for (const id of ['ann', 'ben', 'cat', 'dan']) await addMember(id);
  await run();
  const profits: Record<string, number> = {ann: 400, ben: 300, cat: 200, dan: 100};
  for (let number = 1; number <= 9; number++) {
    const current = (await week('s1-w' + number)) as StoredWeek;
    assert.ok(current, `week ${number} opened`);
    assert.equal(current.stage, number <= 7 ? 'regular' : 'playoffs');
    // five graded bets each, the ledger saying what they earned
    for (const [memberId, profit] of Object.entries(profits)) {
      const {firestore} = server;
      for (let n = 0; n < 5; n++) {
        const id = `${memberId}.${current.id}-${n}`;
        const bet = {
          id,
          memberId,
          stake: 150,
          weekId: current.id,
          status: 'won',
          isPractice: false,
          isStakePublic: true,
          legs: [],
        };
        await firestore.doc('bets/' + id).set(bet);
      }
      const id = `${current.id}-${memberId}:payout`;
      await firestore
        .doc('ledger/' + id)
        .set({id, memberId, weekId: current.id, betId: 'x', kind: 'payout', chips: profit, at: 1});
    }
    setClock(current.finalizesAt + MINUTE);
    await run();
    await run();
  }
  const done = await season();
  assert.deepEqual(done?.seeds, ['ann', 'ben', 'cat', 'dan']);
  assert.ok(done?.isFinished);
  assert.equal(done?.bracket.at(-1)?.winnerId, 'ann');
  assert.equal((await read<Member>('members/ann'))?.tier, 'silver', 'one step a season');
  assert.equal((await read<Member>('members/dan'))?.tier, 'bronze');
  assert.equal((await week('s2-w1'))?.status, 'open');
  assert.equal((await read<{text: string}>('feed/s1-w9:champion'))?.text, 'won the season');
});

test('a feed that has been down since before the last game ended holds the week open, not for ever', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('406', {startsAt: MONDAY_NIGHT});
  setSpread('406');
  const bet = await placeBet(server, 'ann', slip('406'));
  await addGame('406', {startsAt: MONDAY_NIGHT, state: 'live'});
  feeds.isDown = true;
  setClock(NEXT_TUESDAY + MINUTE);
  await findOverdueGames(server);
  await settleDueGames(server);
  await run();
  assert.equal((await storedBet(bet.id)).status, 'open', 'nobody knows yet how it ended');
  feeds.isDown = false;
  feeds.games.set('406', {...(feeds.games.get('406') as Game), state: 'final', homeScore: 110, awayScore: 100});
  passTime(6 * MINUTE);
  await settleDueGames(server);
  await run();
  assert.equal((await storedBet(bet.id)).status, 'won');
  assert.equal((await week())?.status, 'final');
});

test('a feed that stays down ends the wait after six hours', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('406', {startsAt: MONDAY_NIGHT});
  setSpread('406');
  const bet = await placeBet(server, 'ann', slip('406'));
  feeds.isDown = true;
  setClock(NEXT_TUESDAY + 6 * HOUR + MINUTE);
  await run();
  assert.equal((await storedBet(bet.id)).status, 'void');
});
