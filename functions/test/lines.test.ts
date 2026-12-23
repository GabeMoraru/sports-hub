// The boards and the props: what is read, how often, and what is written.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {withChanges, type BoardChanges} from '../../src/model/board.ts';
import type {Game, Market} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {createBoardMemory, refreshBoard, refreshBoards} from '../src/lines/boards.ts';
import {mergeProps, openGame} from '../src/lines/props.ts';
import type {FetchResponse} from '../src/feeds/http.ts';
import {createRealFeeds} from '../src/realFeeds.ts';
import {DAY, HOUR, MINUTE, SECOND, type StoredBoard} from '../src/server.ts';
import {pickBoostedGame} from '../src/weeks/runWeeks.ts';
import {weekBoundsAt} from '../../src/model/week.ts';
import {
  addGame,
  addMember,
  addWeek,
  codeOf,
  feeds,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  slip,
  THURSDAY,
} from './support/hub.ts';
import {atOnce} from './support/crowding.ts';

const updatedAt = async (path: string) => (await server.firestore.doc(path).get()).updateTime?.toMillis();
const changes = async () => (await server.realtime.ref('boardChanges/nba').get()).val() as BoardChanges | null;
/** as a phone puts it together */
const board = async () => {
  const stored = await read<StoredBoard>('boards/nba');
  return stored && withChanges(stored, await changes());
};

test('a board is written when something changes and left alone when nothing does', async () => {
  await addGame('401');
  setSpread('401');
  const memory = createBoardMemory();
  await refreshBoards(server, memory);
  assert.equal((await board())?.games.length, 1);
  assert.equal((await board())?.markets[0].selections[0].price, -110);
  const written = await updatedAt('boards/nba');
  passTime(31 * MINUTE);
  await refreshBoards(server, memory);
  assert.equal(feeds.reads.gameOdds, 2);
  assert.equal(await updatedAt('boards/nba'), written);
  setSpread('401', -120);
  passTime(31 * MINUTE);
  await refreshBoards(server, memory);
  assert.equal((await board())?.markets[0].selections[0].price, -120);
  assert.equal((await board())?.markets[0].movedAt, server.now());
});

test('scores and prices travel by themselves; the document is written again when they add up or its games change', async () => {
  const start = THURSDAY - HOUR;
  for (const id of ['401', '402', '403', '404', '405', '406']) {
    await addGame(id, {state: 'live', startsAt: start, homeScore: 2, awayScore: 0, clockLabel: 'Q1 9:00'});
  }
  await addGame('407');
  setSpread('407');
  let memory = createBoardMemory();
  await refreshBoard(server, 'nba', memory);
  const written = await updatedAt('boards/nba');
  const play = async (homeScore: number) => {
    feeds.games.set('401', {...(feeds.games.get('401') as Game), homeScore});
    passTime(MINUTE);
    await refreshBoard(server, 'nba', memory);
  };
  await play(5);
  assert.deepEqual((await changes())?.games, {401: {homeScore: 5}}, 'only what changed');
  // a cold start goes on from what was sent
  memory = createBoardMemory();
  setSpread('407', -120);
  passTime(31 * MINUTE);
  await play(7);
  assert.equal(await updatedAt('boards/nba'), written);
  const now = await board();
  assert.equal(now?.games.find(({id}) => id === '401')?.homeScore, 7);
  assert.equal(now?.markets[0].selections[0].price, -120);
  assert.equal(now?.markets[0].selections.length, 2);
  await play(2);
  assert.equal((await changes())?.games, undefined, 'back as the document has it: taken back');

  // the seventh starts: its line leaves the board, in the changes or in a new document
  setClock(THURSDAY + 3 * HOUR + MINUTE);
  feeds.games.set('407', {...(feeds.games.get('407') as Game), state: 'live', homeScore: 0, awayScore: 0});
  await play(9);
  assert.deepEqual((await board())?.markets, []);
  assert.equal((await board())?.games.find(({id}) => id === '407')?.state, 'live');
  await addGame('408');
  await play(11);
  assert.notEqual(await updatedAt('boards/nba'), written);
  assert.equal((await changes())?.games, undefined);
  assert.equal((await board())?.games.length, 8);
});

/** the same values with their fields in another order, as a database may give them back */
const reordered = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(reordered);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .toReversed()
      .map(([key, one]) => [key, reordered(one)]),
  );
};
const SIX_LIVE = ['401', '402', '403', '404', '405', '406'];
const LIVE = {state: 'live', startsAt: THURSDAY - HOUR, homeScore: 2, awayScore: 0} as const;

test('changes belong to the document that is stored, whoever wrote it and wherever a run was cut off', async () => {
  for (const id of SIX_LIVE) await addGame(id, LIVE);
  const score = async (homeScore: number, memory: ReturnType<typeof createBoardMemory>, hub = server) => {
    feeds.games.set('401', {...(feeds.games.get('401') as Game), homeScore});
    passTime(MINUTE);
    await refreshBoard(hub, 'nba', memory);
  };
  const shownScore = async () => (await board())?.games.find(({id}) => id === '401')?.homeScore;
  const older = createBoardMemory();
  await score(4, older);

  // the document is stored, and the run ends before its changes are started anew
  const ref = (path: string) => {
    const found = server.realtime.ref(path);
    if (!path.startsWith('boardChanges/')) return found;
    return Object.assign(Object.create(found) as typeof found, {set: () => Promise.reject(new Error('cut off'))});
  };
  const cutOff = {...server, realtime: {ref} as unknown as typeof server.realtime};
  await addGame('407', LIVE);
  await assert.rejects(score(5, createBoardMemory(), cutOff), /cut off/);
  assert.equal(await shownScore(), 5);
  const newer = createBoardMemory();
  await score(6, newer);
  assert.equal(await shownScore(), 6, 'after a cold start');

  // two instances for a moment: the older one still goes by a document that has been replaced since
  feeds.games.delete('407');
  await score(7, newer);
  await score(8, older);
  assert.equal(await shownScore(), 8);
  await score(9, older);
  assert.equal(await shownScore(), 9);
});

test('a cold start does not send a board again because its fields come back in another order', async () => {
  for (const id of SIX_LIVE) await addGame(id, LIVE);
  await refreshBoard(server, 'nba', createBoardMemory());
  const stored = (await read<StoredBoard>('boards/nba'))!;
  // writing the same values over themselves would change nothing, their order included
  await server.firestore.doc('boards/nba').delete();
  await server.firestore.doc('boards/nba').set(reordered(stored) as StoredBoard);
  feeds.games.set('401', {...(feeds.games.get('401') as Game), homeScore: 5});
  passTime(MINUTE);
  await refreshBoard(server, 'nba', createBoardMemory());
  assert.equal((await read<StoredBoard>('boards/nba'))?.writtenAt, stored.writtenAt);
  assert.deepEqual((await changes())?.games, {401: {homeScore: 5}});
});

test('a quiet league is read seldom, one with a game on every minute', async () => {
  const memory = createBoardMemory();
  await refreshBoard(server, 'nba', memory);
  passTime(5 * MINUTE);
  await refreshBoard(server, 'nba', memory);
  assert.equal(feeds.reads.scoreboard, 1);
  await addGame('401', {state: 'live', startsAt: THURSDAY - HOUR, homeScore: 2, awayScore: 0});
  passTime(30 * MINUTE);
  await refreshBoard(server, 'nba', memory);
  passTime(55 * SECOND);
  await refreshBoard(server, 'nba', memory);
  assert.equal(feeds.reads.scoreboard, 3);
});

test('a start closes the pregame lines and removes the props', async () => {
  await addGame('401');
  setSpread('401');
  const memory = createBoardMemory();
  await refreshBoards(server, memory);
  await server.firestore.doc('props/401').set({gameId: '401', markets: [], checkedAt: 0});
  setClock(THURSDAY + 3 * HOUR + MINUTE);
  feeds.games.set('401', {...(feeds.games.get('401') as Game), state: 'live', homeScore: 0, awayScore: 0});
  await refreshBoards(server, memory);
  assert.deepEqual((await board())?.markets, []);
  assert.equal((await read<Game>('games/401'))?.state, 'live');
  assert.deepEqual((await server.realtime.ref('playing').get()).val(), {nba: {401: true}});
  assert.equal(await read('props/401'), undefined);
});

test('one league that cannot be read never stops the others', async () => {
  await addGame('401');
  const broken = {
    ...server,
    feeds: {
      ...server.feeds,
      scoreboard: async (league: string) => {
        if (league === 'nfl') throw new Error('no answer');
        return server.feeds.scoreboard(league as 'nba');
      },
    },
  };
  await refreshBoards(broken, createBoardMemory());
  assert.ok(await board());
});

const prop = (gameId: string, line = 250.5, sides = ['over', 'under']): Market => {
  const id = `${gameId}:playerProp:7:passingYards:${line}`;
  return {
    id,
    gameId,
    kind: 'playerProp',
    phase: 'pregame',
    status: 'open',
    selections: sides.map((side) => ({id: `${id}:${side}`, side: side as 'over', line, price: -110})),
    prop: {playerId: '7', playerName: 'Player Seven', teamId: '1', stat: 'passingYards'},
    checkedAt: 0,
    movedAt: 0,
  };
};

test('opening a game reads its props at most every ten minutes, one reader at a time', async () => {
  await addMember('ann');
  await addGame('601', {league: 'nfl'});
  feeds.props.set('601', [prop('601')]);
  const open = () => openGame(server, 'ann', {gameId: '601'});
  await atOnce(() => Promise.all([open(), open(), open()]));
  await open();
  assert.equal(feeds.reads.props, 1);
  assert.equal(feeds.requests[0].sgoEventId, null, 'the first read searches for the game');
  passTime(11 * MINUTE);
  await open();
  assert.equal(feeds.reads.props, 2);
  assert.equal(feeds.requests[1].sgoEventId, 'event-601');
  assert.equal(feeds.requests[1].maximumEvents, 1);
  assert.equal(await codeOf(openGame(server, 'stranger', {gameId: '601'})), 'notAMember');
  assert.equal(await codeOf(openGame(server, 'ann', {gameId: '../x'})), 'invalid-argument');
  const {days} = (await read<{days: Record<string, number>}>('server/sgoBudget')) ?? {days: {}};
  assert.equal(
    Object.values(days).reduce((a, b) => a + b),
    2,
    'what was not used is given back',
  );
});

test('the SportsGameOdds month is never overspent, and bets outlast browsing', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('601', {league: 'nfl'});
  feeds.props.set('601', [prop('601')]);
  const use = async (events: number, day = THURSDAY - 5 * 24 * HOUR) =>
    server.firestore.doc('server/sgoBudget').set({days: {[Math.floor(day / (24 * HOUR))]: events}, recentRequests: []});
  await use(2100);
  await openGame(server, 'ann', {gameId: '601'});
  assert.equal(feeds.reads.props, 0);
  const bet = () =>
    placeBet(server, 'ann', slip('601', {stake: 25}, {marketId: prop('601').id, side: 'over', seenLine: 250.5}));
  assert.equal(await codeOf(bet()), 'accepted');
  await use(2400);
  passTime(4 * MINUTE);
  assert.equal(await codeOf(bet()), 'marketSuspended', 'a price that cannot be checked takes no bet');
  await use(9999, THURSDAY - 40 * 24 * HOUR);
  assert.equal(await codeOf(bet()), 'accepted', 'an old month no longer counts');
  // ten requests in one minute would be one too many
  await server.firestore.doc('server/sgoBudget').set({days: {}, recentRequests: Array(9).fill(server.now())});
  passTime(4 * MINUTE);
  await server.firestore.doc('server/sgoBudget').set({days: {}, recentRequests: Array(9).fill(server.now())});
  assert.equal(await codeOf(bet()), 'marketSuspended');
});

test('a prop missing from a new read is locked, and one priced one way cannot be faded', async () => {
  const [kept, gone] = mergeProps([prop('601', 250.5), prop('601', 260.5)], [prop('601', 250.5)]);
  assert.equal(kept.status, 'open');
  assert.equal(gone.status, 'suspended');
  await addWeek();
  await addMember('ann');
  await addGame('601', {league: 'ncaaf'});
  feeds.props.set('601', [prop('601', 250.5, ['over'])]);
  const bet = (side: string) =>
    placeBet(server, 'ann', slip('601', {stake: 25}, {marketId: prop('601').id, side, seenLine: 250.5}));
  assert.equal(await codeOf(bet('under')), 'noOtherSide');
  assert.equal(await codeOf(bet('over')), 'accepted');
});

test('the boosted game is Sunday’s last NFL game, or the next league’s, or none', () => {
  const bounds = weekBoundsAt(THURSDAY);
  const game = (id: string, league: Game['league'], startsAt: number) =>
    ({id, league, startsAt, state: 'scheduled'}) as Game;
  const evening = bounds.mondayStartsAt - 10 * HOUR;
  const games = [
    game('1', 'nba', evening + HOUR),
    game('4', 'nfl', evening),
    game('3', 'nfl', evening),
    game('2', 'nfl', evening - HOUR),
    game('5', 'nfl', bounds.mondayStartsAt + HOUR),
  ];
  assert.equal(pickBoostedGame(games, bounds), '3');
  assert.equal(pickBoostedGame(games.slice(0, 1), bounds), '1');
  assert.equal(pickBoostedGame([], bounds), null);
});

test('SportsGameOdds failing or answering with nothing is counted as what it costs: one event', async () => {
  await addMember('ann');
  await addGame('601', {league: 'nfl'});
  const used = async () => {
    const {days} = (await read<{days: Record<string, number>}>('server/sgoBudget')) ?? {days: {}};
    return Object.values(days).reduce((a, b) => a + b, 0);
  };
  const hub = (answer: () => Promise<FetchResponse>) => ({
    ...server,
    feeds: createRealFeeds({
      fetch: async (url) =>
        url.includes('sportsgameodds') ? answer() : {ok: true, status: 200, json: async () => ({athletes: []})},
      now: server.now,
      sgoApiKey: () => 'made-up',
    }),
  });
  const failing = hub(async () => ({ok: false, status: 503, json: async () => null}));
  await assert.rejects(openGame(failing, 'ann', {gameId: '601'}));
  assert.equal(await used(), 1);
  passTime(MINUTE);
  await openGame(
    hub(async () => ({ok: true, status: 200, json: async () => ({data: []})})),
    'ann',
    {gameId: '601'},
  );
  assert.equal(await used(), 2);
});

test('a roster ESPN does not give costs no events', async () => {
  await addMember('ann');
  await addGame('601', {league: 'nfl'});
  let sgoReads = 0;
  const hub = {
    ...server,
    feeds: createRealFeeds({
      fetch: async (url) => {
        if (url.includes('sportsgameodds')) sgoReads++;
        return {ok: false, status: 500, json: async () => null};
      },
      now: server.now,
      sgoApiKey: () => 'made-up',
    }),
  };
  await assert.rejects(openGame(hub, 'ann', {gameId: '601'}));
  assert.equal(sgoReads, 0);
});

test('one member’s openings read SportsGameOdds eight times a day, then show the stored copy', async () => {
  for (const id of ['ann', 'ben']) await addMember(id);
  for (let index = 0; index < 10; index++) {
    await addGame('60' + index, {league: 'nfl'});
    feeds.props.set('60' + index, [prop('60' + index)]);
  }
  await addGame('700');
  const open = (memberId: string, gameId: string) => openGame(server, memberId, {gameId});
  for (let index = 0; index < 10; index++) {
    await open('ann', '60' + index);
    passTime(10 * SECOND);
  }
  assert.equal(feeds.reads.props, 8);
  await open('ann', '700');
  assert.equal(feeds.reads.props, 9, 'ESPN’s props are free');
  await open('ben', '609');
  assert.equal(feeds.reads.props, 10, 'another member has their own eight');
  await open('ann', '609');
  assert.equal(feeds.reads.props, 10);
  setClock(THURSDAY + 24 * HOUR);
  await addGame('610', {league: 'nfl', startsAt: THURSDAY + 30 * HOUR});
  await open('ann', '610');
  assert.equal(feeds.reads.props, 11, 'and tomorrow is another day');
});

test('checking one member’s bets reads SportsGameOdds a bounded number of times a day', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('601', {league: 'nfl', startsAt: THURSDAY + 6 * HOUR});
  feeds.props.set('601', [prop('601')]);
  const bet = () =>
    codeOf(
      placeBet(
        server,
        'ann',
        slip('601', {stake: 25}, {marketId: prop('601').id, side: 'over', seenLine: 250.5, seenPrice: 200}),
      ),
    );
  for (let index = 0; index < 20; index++, passTime(4 * MINUTE)) assert.equal(await bet(), 'oddsChanged');
  assert.equal(await bet(), 'marketSuspended');
  assert.equal(feeds.reads.props, 20);
});

test('opening games cannot spend the month’s events in its first days', async () => {
  const early = Date.parse('2026-11-02T17:00:00Z');
  setClock(early);
  await addMember('ann');
  await addGame('601', {league: 'nfl', startsAt: early + 3 * HOUR});
  const use = (events: number) =>
    server.firestore.doc('server/sgoBudget').set({days: {[Math.floor(early / DAY) - 1]: events}, recentRequests: []});
  await use(800);
  await openGame(server, 'ann', {gameId: '601'});
  assert.equal(feeds.reads.props, 0);
  await use(400);
  await openGame(server, 'ann', {gameId: '601'});
  assert.equal(feeds.reads.props, 1);
  const late = Date.parse('2026-11-29T17:00:00Z');
  setClock(late);
  await server.firestore.doc('server/sgoBudget').set({days: {[Math.floor(late / DAY) - 1]: 1800}, recentRequests: []});
  await addGame('602', {league: 'nfl', startsAt: late + 3 * HOUR});
  await openGame(server, 'ann', {gameId: '602'});
  assert.equal(feeds.reads.props, 2);
});
