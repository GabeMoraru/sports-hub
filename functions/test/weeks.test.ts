// The week's clock: opening, closing, finishing, a crash in the middle, and a whole season to its champion.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {MemberHistory} from '../../src/model/honours.ts';
import type {Game, Member, WeekResult} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {findOverdueGames, settleDueGames} from '../src/bets/settle.ts';
import {HOUR, MINUTE, type Server, type StoredWeek} from '../src/server.ts';
import {removeAccount} from '../src/members/removeAccount.ts';
import {correctWeek} from '../src/weeks/correctWeek.ts';
import type {StoredSeason} from '../src/weeks/season.ts';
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
  wonBet,
} from './support/hub.ts';

const run = (hub: Server = server) => runWeeks(hub, createWeekMemory());
const week = (id = 's1-w1') => read<StoredWeek>('weeks/' + id);
const history = (id: string) => read<MemberHistory>('history/' + id);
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
    const shared = await placeBet(server, 'ann', slip(id, {stake: 150, isShared: true}));
    const against = {stake: 150, fadedBetId: shared.id};
    await placeBet(server, 'ben', slip(id, against, {side: 'away', seenLine: 3.5}));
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
  history: [await history('ann'), await history('ben')],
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
      // the sixth was voided after betting closed: it counts too
      [680, 1, 0, true, 6],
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
  assert.deepEqual(after?.headToHead, [{memberId: 'ann', opponentId: 'ben', wins: 1, losses: 0, ties: 0}]);
  assert.equal((await read<{text: string}>('feed/s1-w1:weeklyWinner'))?.text, 'won the week with +680 chips');
  assert.equal((await week())?.status, 'final');
  assert.equal((await week('s1-w2'))?.status, 'open');
  assert.equal(await chipsOf('ann', 's1-w2'), 1000);
  assert.ok(await isLedgerRight('ann'));
  const {1: annWeek} = (await history('ann'))!.seasons.s1.weeks;
  const {kept, recap, ...numbers} = annWeek;
  assert.deepEqual(numbers, {
    number: 1,
    profit: 680,
    settledBets: 6,
    isCounted: true,
    wins: 5,
    losses: 0,
    pushes: 0,
    follows: [],
    timesTailed: 0,
  });
  const none = {wins: 0, losses: 0, pushes: 0};
  assert.deepEqual((await history('ben'))?.seasons.s1.weeks[1].follows, [
    {memberId: 'ann', tailed: none, faded: {...none, losses: 5}},
  ]);
  assert.deepEqual([kept.length, kept[0].picks.length, kept[0].payout], [1, 1, 286]);
  assert.deepEqual((await history('ben'))?.seasons.s1.weeks[1].kept, []);
  assert.equal((await history('ben'))?.seasons.s1.end, null);

  // and the week told to each: everyone's places, the season's, what they were on
  const benRecap = (await history('ben'))?.seasons.s1.weeks[1].recap;
  assert.deepEqual([recap?.place, recap?.beat, recap?.best?.payout], [1, ['ben'], 286]);
  assert.deepEqual([benRecap?.place, benRecap?.ahead], [2, {memberId: 'ann', chips: 1430}]);
  assert.deepEqual([recap?.winner?.memberId, benRecap?.winner?.memberId], ['ann', 'ann']);
  assert.equal(benRecap?.season?.rank, 2);
  assert.match(recap?.best?.reason ?? '', /by \d+/, 'the games say how');
});

test('a final week says nothing before it is final, and a late correction puts everything right', async () => {
  await playedWeek();
  assert.equal(await history('ann'), undefined);
  await assert.rejects(correctWeek(server, 's1-w1'), /not final/);
  setClock(NEXT_TUESDAY + MINUTE);
  await run();
  await run();
  const before = await outcome();
  await server.firestore.doc('feed/s1-w1:weeklyWinner').update({reactions: {fire: ['ben']}});
  assert.deepEqual(await correctWeek(server, 's1-w1'), {unreadGames: [], changed: []});
  assert.deepEqual(await outcome(), before, 'nothing to correct, nothing changes');

  // three of the scores were wrong: the away side had covered. One game has left the feed.
  for (const id of ['401', '402', '403'])
    feeds.games.set(id, {...(feeds.games.get(id) as Game), homeScore: 100, awayScore: 130});
  feeds.games.delete('405');
  const {unreadGames, changed} = await correctWeek(server, 's1-w1');
  assert.deepEqual(unreadGames, ['405']);
  assert.deepEqual(changed.map(({memberId, before: was, after}) => [memberId, was, after]).toSorted(), [
    ['ann', 680, -178],
    ['ben', -750, 108],
  ]);
  const after = await outcome();
  assert.deepEqual(
    after.season?.standings.map(({memberId}) => memberId),
    ['ben', 'ann'],
  );
  assert.equal(after.season?.headToHead[0].memberId, 'ben');
  assert.deepEqual(
    after.history.map((one) => [one?.seasons.s1.weeks[1].profit, one?.seasons.s1.weeks[1].wins]),
    [
      [-178, 2],
      [108, 3],
    ],
  );
  assert.ok((await isLedgerRight('ann')) && (await isLedgerRight('ben')));
  const news = await read<{memberId: string; reactions: object}>('feed/s1-w1:weeklyWinner');
  assert.deepEqual([news?.memberId, news?.reactions], ['ben', {fire: ['ben']}]);
  assert.equal((await week('s1-w2'))?.status, 'open', 'the week being played goes on');
  assert.equal(await chipsOf('ann', 's1-w2'), 1000);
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

test('a run overtaken by another while it closes a week does not open a second one', async () => {
  await playedWeek();
  setClock(NEXT_TUESDAY + MINUTE);
  const {firestore} = server;
  let isOvertaken = false;
  const slow: Server = {
    ...server,
    firestore: Object.create(firestore, {
      batch: {
        value: () => {
          const batch = firestore.batch();
          const commit = batch.commit.bind(batch);
          batch.commit = async () => {
            // the results are worked out: meanwhile the next minute's run writes them and opens the next week
            if (!isOvertaken) {
              isOvertaken = true;
              await run();
            }
            return commit();
          };
          return batch;
        },
      },
    }) as Server['firestore'],
  };
  await run(slow);
  assert.ok(isOvertaken);
  assert.equal((await week('s1-w2'))?.status, 'open');
  assert.equal(await week('s1-w3'), undefined, 'no week number is skipped');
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
        await firestore.doc('bets/' + id).set(wonBet(id, memberId, current.id));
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
  assert.deepEqual(
    done?.plate?.map(({memberId, place, previousPlace}) => [memberId, place, previousPlace]),
    [
      ['cat', 1, 1],
      ['dan', 2, 2],
    ],
    'the two who lost the semifinals play for the Plate',
  );
  assert.equal((await read<{text: string}>('feed/s1-w9:plate'))?.text, 'won the Plate');
  assert.equal((await season('s2'))?.plateHolderId, 'cat');
  const kept = async (id: string) => (await history(id))?.seasons.s1;
  assert.deepEqual((await kept('ann'))?.end, {
    rank: 1,
    members: 4,
    isInPlayoffs: true,
    championId: 'ann',
    plateWinnerId: 'cat',
  });
  assert.deepEqual((await kept('dan'))?.end, {
    rank: 4,
    members: 4,
    isInPlayoffs: true,
    championId: 'ann',
    plateWinnerId: 'cat',
  });
  assert.equal(Object.keys((await kept('ann'))?.weeks ?? {}).length, 9);
  const finalRecap = async (id: string) => (await kept(id))?.weeks[9].recap;
  assert.deepEqual((await finalRecap('ann'))?.tier, {from: 'bronze', to: 'silver', isFinal: true});
  assert.equal((await finalRecap('ann'))?.match?.isWon, true);
  assert.deepEqual((await finalRecap('dan'))?.plate, {rank: 2, previousRank: 2, members: 2, isOver: true});
  assert.equal((await kept('dan'))?.weeks[8].recap?.plate, null, 'the week that put dan out is told as that');

  // the final was scored wrong: the cup and the Plate change hands, the regular season stays, the new season goes on
  const nextSeason = await season('s2');
  const {firestore} = server;
  await firestore.doc('ledger/s1-w9-ann:payout').update({chips: 50});
  await firestore.doc('ledger/s1-w9-dan:payout').update({chips: 900});
  await correctWeek(server, 's1-w9');
  const corrected = await season();
  assert.equal(corrected?.bracket.at(-1)?.winnerId, 'ben');
  assert.deepEqual(corrected?.standings, done?.standings);
  assert.equal((await finalRecap('ann'))?.match?.isWon, false, 'and so does its recap');
  for (const id of ['ann', 'dan']) {
    assert.equal((await kept(id))?.end?.championId, 'ben');
    assert.equal((await kept(id))?.end?.plateWinnerId, 'dan');
  }
  assert.equal((await read<{memberId: string}>('feed/s1-w9:plate'))?.memberId, 'dan');
  assert.equal((await season('s2'))?.plateHolderId, 'dan', 'and the next season names the right one');
  assert.equal((await read<{memberId: string}>('feed/s1-w9:champion'))?.memberId, 'ben');
  assert.deepEqual((await season('s2'))?.standings, nextSeason?.standings);
  assert.deepEqual((await season('s2'))?.headToHead, corrected?.headToHead);
  assert.equal((await read<Member>('members/ann'))?.tier, 'silver', 'tiers stay as they were given');
});

test('rivals are drawn as a week opens, kept with its results, and outlive an account and a correction', async () => {
  await playedWeek();
  setClock(NEXT_TUESDAY - HOUR);
  // joined on the last night: new, so in the next draw
  await addMember('cat');
  // has not bet since long before last week
  await addMember('dan');
  await server.firestore.doc('members/dan').update({joinedAt: 1});
  await server.firestore.doc('weeks/s1-w1').update({pairings: [{memberIds: ['ben', 'ann']}]});
  setClock(NEXT_TUESDAY + MINUTE);
  await run();
  const kept = async (id: string) => (await history(id))?.seasons.s1.weeks[1].rivals;
  assert.deepEqual(await kept('ann'), [{memberId: 'ben', profit: -750, isCounted: true}]);
  assert.deepEqual(await kept('ben'), [{memberId: 'ann', profit: 680, isCounted: true}]);
  assert.equal(await kept('cat'), undefined);
  assert.deepEqual((await week('s1-w2'))?.pairings, [{memberIds: ['ann', 'cat', 'ben']}], 'an odd one makes three');

  for (const id of ['401', '402', '403'])
    feeds.games.set(id, {...(feeds.games.get(id) as Game), homeScore: 100, awayScore: 130});
  await correctWeek(server, 's1-w1');
  assert.deepEqual(await kept('ann'), [{memberId: 'ben', profit: 108, isCounted: true}]);
  assert.deepEqual((await week('s1-w2'))?.pairings, [{memberIds: ['ann', 'cat', 'ben']}], 'the draw stands');

  // cat leaves in the middle of the week: the other two go on
  await server.firestore.doc('usernames/cat').set({memberId: 'cat'});
  await removeAccount(server, {deleteUser: async () => {}}, 'cat');
  setClock(NEXT_TUESDAY + 7 * 24 * HOUR + MINUTE);
  await run();
  assert.deepEqual(
    (await history('ann'))?.seasons.s1.weeks[2].rivals?.map(({memberId}) => memberId),
    ['ben'],
  );
  assert.deepEqual((await week('s1-w3'))?.pairings, [{memberIds: ['ben', 'ann']}]);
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
