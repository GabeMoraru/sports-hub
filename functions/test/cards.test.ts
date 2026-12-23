// Today's card: posted, picked by the server's clock, private until the start, graded, corrected, closed with the week.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {CardPicks, CardTable, DailyCard} from '../../src/model/dailyCard.ts';
import type {MemberHistory} from '../../src/model/honours.ts';
import type {FeedItem, Game, League} from '../../src/model/types.ts';
import {createCardMemory, runCards} from '../src/cards/followCards.ts';
import {pickCardSide} from '../src/cards/pickCardSide.ts';
import {createBoardMemory, refreshBoards} from '../src/lines/boards.ts';
import {removeAccount} from '../src/members/removeAccount.ts';
import {DAY, HOUR, MINUTE, type StoredWeek} from '../src/server.ts';
import {finalizeWeek} from '../src/weeks/finalizeWeek.ts';
import {atOnce} from './support/crowding.ts';
import {
  addGame,
  addMember,
  addWeek,
  chipsOf,
  codeOf,
  feeds,
  NEXT_TUESDAY,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  THURSDAY,
  WEEK_ID,
} from './support/hub.ts';

const TODAY = '2026-10-08';
const FRIDAY = '2026-10-09';
const TIP_OFF = THURSDAY + 3 * HOUR;
const LEAGUES_OF_GAMES: League[] = ['nba', 'nfl', 'ncaab'];

async function addGames(ids: readonly string[], startsAt = TIP_OFF) {
  for (const [index, id] of ids.entries()) {
    await addGame(id, {league: LEAGUES_OF_GAMES[index % 3], startsAt: startsAt + index * HOUR});
    setSpread(id, -110, {line: -3.5});
  }
  await refreshBoards(server, createBoardMemory());
}
async function setUp() {
  await addWeek();
  for (const id of ['ann', 'bob', 'cat']) await addMember(id);
  await addGames(['401', '402', '403']);
  const memory = createCardMemory();
  await runCards(server, memory);
  return memory;
}
const pick = (memberId: string, gameId: string, side: string, cardId = TODAY) =>
  codeOf(pickCardSide(server, memberId, {cardId, gameId, side}));
const pickAll = async (memberId: string, sides: readonly string[], cardId = TODAY, first = 401) => {
  for (const [index, side] of sides.entries())
    assert.equal(await pick(memberId, String(first + index), side, cardId), 'accepted');
};
const change = (id: string, game: Partial<Game>) => feeds.games.set(id, {...(feeds.games.get(id) as Game), ...game});
/** home by `margin`, as the boards or the grading store it */
async function finish(id: string, margin: number) {
  change(id, {state: 'final', homeScore: 100 + margin, awayScore: 100});
  await server.firestore.doc('games/' + id).set(feeds.games.get(id) as Game);
}
const card = async (id = TODAY) => (await read<DailyCard>('cards/' + id)) as DailyCard;
const resultsOf = async (id = TODAY) => (await card(id)).games.map(({result}) => result);
const table = async (weekId = WEEK_ID) => (await read<CardTable>('cardTables/' + weekId)) as CardTable;
const rowOf = async (memberId: string) => (await table()).rows.find((row) => row.memberId === memberId);

test('one card a day, its lines as they were posted', async () => {
  const memory = await setUp();
  const posted = await card();
  assert.deepEqual(
    posted.games.map(({gameId, homeLine}) => [gameId, homeLine]),
    [
      ['401', -3.5],
      ['402', -3.5],
      ['403', -3.5],
    ],
  );
  setSpread('401', -110, {line: -9.5});
  passTime(31 * MINUTE);
  await refreshBoards(server, createBoardMemory());
  await atOnce(() => Promise.all([runCards(server, memory), runCards(server, createCardMemory())]));
  assert.deepEqual(await card(), posted);
});

test('no card with two games, before its hour, or without a week', async () => {
  await addGames(['401', '402']);
  await runCards(server, createCardMemory());
  await addWeek();
  await runCards(server, createCardMemory());
  assert.equal(await read('cards/' + TODAY), undefined, 'two games');
  setClock(Date.parse('2026-10-09T11:00Z'));
  await addGames(['401', '402', '403'], THURSDAY + DAY);
  await runCards(server, createCardMemory());
  assert.equal(await read('cards/' + FRIDAY), undefined, 'seven in the morning');
  passTime(HOUR);
  await runCards(server, createCardMemory());
  assert.equal((await card(FRIDAY)).games.length, 3);
});

test('a pick can change until the start, by the server’s clock, and costs no chips', async () => {
  await setUp();
  // nothing left to bet with
  await server.firestore.doc(`weeks/${WEEK_ID}/bankrolls/ann`).set({memberId: 'ann', chips: 0});
  assert.equal(await pick('ann', '401', 'home'), 'accepted');
  setClock(TIP_OFF - 1);
  assert.equal(await pick('ann', '401', 'away'), 'accepted');
  assert.deepEqual((await read<CardPicks>(`weeks/${WEEK_ID}/cardPicks/ann`))?.sides, {401: 'away'});
  assert.equal(await chipsOf('ann'), 0);
  setClock(TIP_OFF);
  assert.equal(await pick('ann', '401', 'home'), 'pickLocked');
  assert.equal(await pick('ann', '402', 'home'), 'accepted', 'the later games are still open');
  await server.firestore.doc('games/402').update({state: 'live'});
  assert.equal(await pick('ann', '402', 'away'), 'pickLocked', 'one that started early is not');
  assert.equal(await pick('eve', '403', 'home'), 'notAMember');
  for (const [gameId, side, cardId] of [
    ['999', 'home', TODAY],
    ['403', 'over', TODAY],
    ['../x', 'home', TODAY],
    ['403', 'home', '2020-01-01'],
    ['403', 'home', '../members/ann'],
  ])
    assert.equal(await pick('ann', gameId, side, cardId), 'invalid-argument');
});

test('sides are shown as each game starts, in one write, and a pick at that moment is shown or refused', async () => {
  const memory = await setUp();
  await pickAll('ann', ['home', 'home', 'home']);
  await pickAll('bob', ['away']);
  setClock(TIP_OFF - MINUTE);
  await runCards(server, memory);
  assert.ok((await card()).games.every(({takers}) => takers === null));
  assert.ok(!JSON.stringify([await card(), await table()]).includes('ann'), 'not even that somebody picked');
  setClock(TIP_OFF);
  const [answer] = await atOnce(() => Promise.all([pick('cat', '401', 'home'), runCards(server, memory)]));
  assert.equal(answer, 'pickLocked');
  const {games} = await card();
  assert.deepEqual(games[0].takers, {home: ['ann'], away: ['bob']});
  assert.equal(games[1].takers, null);
});

test('graded from the finals, a push and a called-off game taken off, corrected', async () => {
  const memory = await setUp();
  await server.firestore
    .doc('cards/' + TODAY)
    .update({games: (await card()).games.map((game, index) => (index === 1 ? {...game, homeLine: -3} : game))});
  memory.cards = null;
  await pickAll('ann', ['home', 'home', 'home']);
  await pickAll('bob', ['away', 'home', 'away']);
  setClock(TIP_OFF + 5 * HOUR);
  await finish('401', 10);
  await finish('402', 3);
  change('403', {state: 'postponed'});
  await server.firestore.doc('games/403').update({state: 'postponed'});
  await runCards(server, memory);
  assert.deepEqual(await resultsOf(), ['home', 'off', 'off']);
  assert.deepEqual(await rowOf('ann'), {memberId: 'ann', right: 1, wrong: 0, run: 1, bestRun: 1});
  assert.deepEqual(await rowOf('bob'), {memberId: 'bob', right: 0, wrong: 1, run: 0, bestRun: 0});
  await finish('401', 3);
  passTime(HOUR);
  await runCards(server, memory);
  assert.deepEqual(await resultsOf(), ['away', 'off', 'off']);
  assert.deepEqual([(await rowOf('ann'))?.run, (await rowOf('bob'))?.run], [0, 1]);
});

test('a clean card is told, and taken back with a correction', async () => {
  const memory = await setUp();
  await pickAll('ann', ['home', 'home', 'home']);
  await pickAll('bob', ['home', 'home']);
  setClock(TIP_OFF + 5 * HOUR);
  for (const id of ['401', '402', '403']) await finish(id, 7);
  await runCards(server, memory);
  const item = await read<FeedItem>(`feed/${TODAY}:cleanCard:ann`);
  assert.equal(item?.text, 'had a clean card, 3 for 3');
  assert.equal(await read(`feed/${TODAY}:cleanCard:bob`), undefined, 'one game was not picked');
  await finish('402', 1);
  passTime(HOUR);
  await runCards(server, memory);
  assert.equal(await read(`feed/${TODAY}:cleanCard:ann`), undefined);
});

test('a final nobody saw is asked for', async () => {
  const memory = await setUp();
  await pickAll('ann', ['home', 'home', 'home']);
  setClock(TIP_OFF + 9 * HOUR);
  for (const id of ['401', '402', '403']) change(id, {state: 'final', homeScore: 110, awayScore: 100});
  await runCards(server, memory);
  assert.deepEqual(await resultsOf(), ['home', 'home', 'home']);
});

test('the week closes its cards, the best eye is told, and runs go on into the next', async () => {
  const memory = await setUp();
  await pickAll('ann', ['home', 'home', 'home']);
  await pickAll('bob', ['home', 'home', 'away']);
  setClock(TIP_OFF + 5 * HOUR);
  await finish('401', 7);
  await finish('402', 7);
  // stopped, and never finished
  await server.firestore.doc('games/403').update({state: 'live'});
  await runCards(server, memory);
  setClock(NEXT_TUESDAY);
  // a run that stops after the cards are closed does the rest the next time
  assert.ok(await finalizeWeek(server, WEEK_ID));
  assert.deepEqual(await resultsOf(), ['home', 'home', 'off']);
  assert.equal((await table()).isFinal, true);
  assert.match((await read<FeedItem>(`feed/${WEEK_ID}:bestEye:ann`))!.text, /^shared the week’s best eye, 2 of 2/);
  assert.ok(await read(`feed/${WEEK_ID}:bestEye:bob`));
  const history = await read<MemberHistory>('history/ann');
  assert.deepEqual(history?.seasons.s1.weeks[1].card, {right: 2, wrong: 0, isBestEye: true});
  assert.equal((await read<MemberHistory>('history/cat'))?.seasons.s1.weeks[1].card, undefined);
  // a score that changes now changes nothing
  await finish('401', 1);
  await runCards(server, createCardMemory());
  assert.deepEqual(await resultsOf(), ['home', 'home', 'off']);

  await addWeek({id: 's1-w2', number: 2, opensAt: NEXT_TUESDAY, finalizesAt: NEXT_TUESDAY + 7 * DAY});
  // two days nobody plays
  setClock(NEXT_TUESDAY + 2 * DAY + 3 * HOUR);
  await addGames(['501', '502', '503'], NEXT_TUESDAY + 2 * DAY + 6 * HOUR);
  await runCards(server, memory);
  const next = (await table('s1-w2')).rows.find(({memberId}) => memberId === 'ann');
  assert.deepEqual(next, {memberId: 'ann', right: 0, wrong: 0, run: 2, bestRun: 2});
  await pickAll('ann', ['home', 'away', 'away'], '2026-10-15', 501);
  setClock(NEXT_TUESDAY + 2 * DAY + 12 * HOUR);
  for (const id of ['501', '502', '503']) await finish(id, 7);
  await runCards(server, memory);
  const after = (await table('s1-w2')).rows.find(({memberId}) => memberId === 'ann');
  assert.deepEqual(after, {memberId: 'ann', right: 1, wrong: 2, run: 0, bestRun: 3});
  assert.deepEqual((await card('2026-10-15')).runsBefore, {ann: 2});
});

test('a card that cannot be read keeps a week from its results for a quarter of an hour at most', async () => {
  await setUp();
  await server.firestore.doc('cards/' + FRIDAY).set({id: FRIDAY, weekId: WEEK_ID});
  setClock(NEXT_TUESDAY);
  await assert.rejects(finalizeWeek(server, WEEK_ID), 'it may be over in a minute');
  passTime(15 * MINUTE);
  assert.ok(await finalizeWeek(server, WEEK_ID));
  assert.equal((await read<StoredWeek>('weeks/' + WEEK_ID))?.status, 'final');
});

test('someone who is removed leaves every card and table', async () => {
  const memory = await setUp();
  await server.firestore.doc('usernames/ann').set({memberId: 'ann'});
  await pickAll('ann', ['home', 'home', 'home']);
  await pickAll('bob', ['away', 'home', 'home']);
  setClock(TIP_OFF + 90 * MINUTE);
  await finish('401', 7);
  await runCards(server, memory);
  assert.ok(await rowOf('ann'));
  await removeAccount(server, {deleteUser: async () => {}}, 'ann');
  passTime(2 * HOUR);
  await runCards(server, memory);
  const stored = JSON.stringify([await card(), await table()]);
  assert.ok(!stored.includes('ann') && stored.includes('bob'));
  assert.equal(await read(`weeks/${WEEK_ID}/cardPicks/ann`), undefined);
});
