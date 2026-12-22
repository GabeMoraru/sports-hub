// What a live node says beside the price: the situation, and how the players members bet on are doing.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Game, GameSituation, Market} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {createBoardMemory, refreshBoards} from '../src/lines/boards.ts';
import {pollLive, type LiveNode} from '../src/live/poll.ts';
import type {PlayersNow} from '../src/live/propProgress.ts';
import {HOUR, MINUTE, type StoredBoard} from '../src/server.ts';
import {
  addGame,
  addMember,
  addWeek,
  feeds,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  slip,
  THURSDAY,
} from './support/hub.ts';

const TIP_OFF = THURSDAY + 3 * HOUR;
const secondAndSeven: GameSituation = {kind: 'football', possession: 'home', down: 2, distance: 7, yardLine: 66};
const points = (playerId: string): Market => {
  const id = `401:playerProp:${playerId}:points:20.5`;
  return {
    id,
    gameId: '401',
    kind: 'playerProp',
    phase: 'pregame',
    status: 'open',
    selections: (['over', 'under'] as const).map((side) => ({id: `${id}:${side}`, side, line: 20.5, price: -110})),
    prop: {playerId, playerName: 'Player ' + playerId, teamId: '1', stat: 'points'},
    checkedAt: 0,
    movedAt: 0,
  };
};
const node = async () => (await server.realtime.ref('live/401').get()).val() as LiveNode & {players?: PlayersNow};
const change = (some: Partial<Game>) => feeds.games.set('401', {...(feeds.games.get('401') as Game), ...some});

/** ann has a bet on player 7's points, and the game has been on for `minutes` */
async function setUp(minutes: number, league: Game['league'] = 'nba') {
  await addWeek();
  await addMember('ann');
  await addGame('401', {startsAt: TIP_OFF, league});
  setSpread('401', -110, {live: true});
  feeds.props.set('401', [points('7'), points('8')]);
  await placeBet(server, 'ann', slip('401', {}, {marketId: points('7').id, side: 'over', seenLine: 20.5}));
  setClock(TIP_OFF + minutes * MINUTE);
  await addGame('401', {startsAt: TIP_OFF, league, state: 'live', homeScore: 40, awayScore: 38, clockLabel: 'Q2 4:12'});
  await server.realtime.ref('watching/401/ann').set(true);
}

test('a player somebody bet on is followed in the live node, and nobody else', async () => {
  await setUp(30);
  feeds.playerStats.set('401', {7: {points: 18, rebounds: 4}, 8: {points: 11}});
  await pollLive(server, 'a');
  assert.deepEqual((await node()).players, {7: {points: 18}});
  assert.equal(feeds.reads.playerStats, 2, 'every third round of six');
  assert.equal(feeds.reads.scoreboard, 6);
});

test('who to follow is looked up once a game, after the last bets are in', async () => {
  await setUp(1);
  let bets = 0;
  const counting = {
    ...server,
    firestore: new Proxy(server.firestore, {
      get(target, name) {
        const value = Reflect.get(target, name) as unknown;
        if (name === 'collection')
          return (path: string) => {
            const collection = target.collection(path);
            const where = collection.where.bind(collection) as (...parts: unknown[]) => unknown;
            collection.where = ((...parts: unknown[]) => {
              if (parts[0] === 'gameIds') bets++;
              return where(...parts);
            }) as typeof collection.where;
            return collection;
          };
        return typeof value === 'function' ? (value.bind(target) as unknown) : value;
      },
    }),
  };
  for (const [holder, lookups] of [
    ['a', 1],
    // the game is two minutes old by now: this answer is kept
    ['b', 2],
    ['c', 2],
    ['d', 2],
  ] as const) {
    await pollLive(counting, holder);
    passTime(10_000);
    assert.equal(bets, lookups, holder);
  }
});

test('a game nobody has a prop on costs no box score', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('401', {startsAt: TIP_OFF, state: 'live', homeScore: 1, awayScore: 0});
  setClock(TIP_OFF + HOUR);
  await server.realtime.ref('watching/401/ann').set(true);
  await pollLive(server, 'a');
  assert.equal(feeds.reads.playerStats, 0);
});

test('a box score that cannot be read leaves the prices as they are', async () => {
  await setUp(30);
  const broken = {...server, feeds: {...server.feeds, playerStats: () => Promise.reject(new Error('no box score'))}};
  assert.equal(await pollLive(broken, 'a'), 'done');
  assert.equal((await node()).markets[0].status, 'open');
  assert.equal((await node()).players, undefined);
});

test('the last numbers are read as the game ends', async () => {
  await setUp(30);
  feeds.playerStats.set('401', {7: {points: 18}});
  const ending = {
    ...server,
    async sleep(milliseconds: number) {
      await server.sleep(milliseconds);
      change({state: 'final', homeScore: 110});
      feeds.playerStats.set('401', {7: {points: 24}});
    },
  };
  await pollLive(ending, 'a');
  assert.deepEqual((await node()).players, {7: {points: 24}});
  assert.equal((await server.realtime.ref('server/propSubjects/401').get()).val(), null);
});

test('an NBA game’s fouls come with the next round, and go with the quarter', async () => {
  await setUp(30);
  const bonus: GameSituation = {
    kind: 'basketball',
    homeFouls: 5,
    awayFouls: 2,
    isHomeInBonus: false,
    isAwayInBonus: true,
    homeTimeouts: 4,
  };
  feeds.situations.set('401', bonus);
  await pollLive(server, 'a');
  assert.deepEqual((await node()).game.situation, bonus);
  change({clockLabel: 'End of Q2'});
  await pollLive(server, 'b');
  assert.equal((await node()).game.situation, undefined);
  change({clockLabel: 'Q3 11:40'});
  const broken = {...server, feeds: {...server.feeds, situation: () => Promise.reject(new Error('nothing there'))}};
  assert.equal(await pollLive(broken, 'c'), 'done');
  assert.equal((await node()).game.situation, undefined);
  assert.equal((await node()).markets[0].status, 'open');
});

test('the situation follows the play, goes when it is over, and never reaches the board', async () => {
  await setUp(30, 'nfl');
  change({situation: secondAndSeven});
  const seen: (GameSituation | undefined)[] = [];
  const playing = {
    ...server,
    async sleep(milliseconds: number) {
      await server.sleep(milliseconds);
      seen.push((await node()).game.situation);
      if (seen.length === 1) change({situation: {...secondAndSeven, down: 3, distance: 2, yardLine: 71}});
      if (seen.length === 2) change({situation: undefined, clockLabel: 'Halftime'});
    },
  };
  await pollLive(playing, 'a');
  assert.deepEqual(seen.slice(0, 3), [
    secondAndSeven,
    {...secondAndSeven, down: 3, distance: 2, yardLine: 71},
    undefined,
  ]);
  const {game} = await node();
  assert.equal(game.clockLabel, 'Halftime');
  assert.equal(game.home.name, 'Team 1', 'the rest of the game is still there');

  change({situation: secondAndSeven});
  await refreshBoards(server, createBoardMemory());
  assert.equal((await read<StoredBoard>('boards/nfl'))?.games[0].situation, undefined);
});
