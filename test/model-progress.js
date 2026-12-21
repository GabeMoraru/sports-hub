// How a bet is doing right now (src/model/progress.ts) and what a season earns (src/model/honours.ts).
import assert from 'node:assert/strict';
import {earlierBets} from '../src/app/sample/history.ts';
import {
  bestWin,
  betRecord,
  pastSeasons,
  seasonEnd,
  seasonHonours,
  seasonWeeks,
  weekRecord,
} from '../src/model/honours.ts';
import {isBetLive, legProgress, pointsNeeded, pointsToSpare} from '../src/model/progress.ts';

const leg = (marketKind, side, line, result = 'open') => ({marketKind, side, line, prop: null, result});
const game = (state, homeScore, awayScore) => ({state, homeScore, awayScore, players: null});

assert.deepEqual(legProgress(leg('spread', 'home', -2.5), game('live', 20, 17)), {state: 'ahead', margin: 0.5});
assert.equal(legProgress(leg('spread', 'away', 2.5), game('live', 20, 17)).state, 'behind');
assert.equal(legProgress(leg('spread', 'home', -3), game('live', 20, 17)).state, 'level');
assert.equal(legProgress(leg('moneyline', 'home', null), game('scheduled', 0, 0)).state, 'scheduled');
assert.equal(legProgress(leg('playerProp', 'over', 20.5), game('live', 20, 17)).state, 'unmeasured');
assert.equal(legProgress(leg('spread', 'home', -2.5, 'lost'), game('final', 20, 19)).state, 'lost');
assert.equal(legProgress(leg('total', 'over', 48.5), null).state, 'scheduled', 'a game that has not loaded');

// a half line is passed by the next whole point; a whole line has to be passed, not met
assert.equal(pointsNeeded(37 - 48.5), 12);
assert.equal(pointsNeeded(0), 1);
assert.equal(pointsToSpare(48.5 - 37), 11);
assert.equal(pointsToSpare(3), 2);

const live = {g1: game('live', 1, 0), g2: game('scheduled', 0, 0)};
const gameOf = (id) => live[id] ?? null;
assert.equal(isBetLive({legs: [{result: 'open', gameId: 'g1'}]}, gameOf), true);
assert.equal(
  isBetLive(
    {
      legs: [
        {result: 'won', gameId: 'g1'},
        {result: 'open', gameId: 'g2'},
      ],
    },
    gameOf,
  ),
  false,
);

// the sample member's season: five finished weeks, the sixth being played
const bets = earlierBets(Date.now(), 6);
const [{memberId}] = bets;
const week = {id: 'sample-w6', seasonId: 'sample', number: 6};
const view = (more = {}) => seasonWeeks({memberId, week, bets, isWhole: true, ...more});
const weeks = view();
assert.deepEqual(
  weeks.map(({when}) => when),
  ['past', 'past', 'past', 'past', 'past', 'now', 'ahead'],
);
assert.equal(weeks[6].profit, null, 'a week ahead has no profit yet, not a profit of 0');
const best = Math.max(...weeks.filter((one) => one.isCounted).map((one) => one.profit));
const NOTHING = {isInPlayoffs: false, isChampion: false};
const earned = (honours) => honours.filter((honour) => honour.isEarned).map((honour) => honour.kind);
const honours = seasonHonours(weeks, NOTHING);
assert.deepEqual(earned(honours), ['bestWeek', 'longshot', 'parlay', 'allIn']);
assert.equal(honours[0].week.profit, best);

// with older bets missing, the oldest week at hand may be cut short: it is unknown, never a wrong number
const newest = bets.filter((bet) => bet.weekId !== 'sample-w1').slice(0, -1);
const partial = view({bets: newest, isWhole: false});
assert.deepEqual([partial[0].profit, partial[1].profit], [null, null]);
assert.equal(partial[2].profit, weeks[2].profit);

// the weeks the server kept say exactly what the bets would have said, whatever has left the phone
const stored = Object.fromEntries(
  weeks
    .filter(({when}) => when === 'past')
    .map((one) => [
      one.number,
      weekRecord(
        one.number,
        one,
        bets.filter((bet) => bet.weekId === one.weekId),
      ),
    ]),
);
assert.deepEqual(view({bets: [], isWhole: false, stored}).slice(0, 5), weeks.slice(0, 5));
assert.deepEqual(seasonHonours(view({bets: newest, isWhole: false, stored}), NOTHING), honours);
assert.deepEqual(betRecord(view({bets: [], isWhole: false, stored})), betRecord(weeks));
assert.ok(
  Object.values(stored).every(({kept}) => kept.length <= 4 && JSON.stringify(kept).length < 1500),
  'a week stays small',
);
// someone else's week being played: nothing about it is known
assert.equal(view({bets: [], isWhole: false, stored})[5].profit, null);
// the last week of a season is the newest there is, and still a finished one
assert.equal(view({week: {...week, status: 'final'}})[5].when, 'past');

// results not watched yet: their week says nothing, and neither do the trophies they earned
const {allIn} = Object.fromEntries(honours.map((honour) => [honour.kind, honour.bet]));
for (const more of [{}, {stored}]) {
  const held = view({...more, unseenIds: [allIn.id]});
  assert.deepEqual([held[4].profit, held[4].isHeld, held[3].isHeld], [null, true, false]);
  assert.equal(betRecord(held).wins, betRecord(weeks).wins - 1);
  assert.deepEqual(earned(seasonHonours(held, NOTHING)), ['bestWeek', 'longshot', 'parlay']);
  assert.notEqual(bestWin(held).id, allIn.id);
}

// nothing is earned by losing, or by a season with no bets
const lost = bets.filter((bet) => bet.status === 'lost');
assert.deepEqual(earned(seasonHonours(view({bets: lost}), NOTHING)), []);
assert.deepEqual(earned(seasonHonours(view({bets: []}), NOTHING)), []);

// seasons gone by, newest first, each led by the hardest thing won
const final = [{id: 'f', round: 1, higherSeedId: memberId, lowerSeedId: 'ben', winnerId: 'ben'}];
const lostFinal = seasonEnd(memberId, ['ben', memberId, 'cat'], final);
assert.deepEqual(lostFinal, {rank: 2, members: 3, isInPlayoffs: true, championId: 'ben'});
const wonFinal = seasonEnd(memberId, [memberId], [{...final[0], winnerId: memberId}]);
const satOut = seasonEnd(memberId, ['ben'], []);
assert.equal(satOut.rank, null);
const seasons = {
  s9: {weeks: stored, end: lostFinal},
  s10: {weeks: {}, end: wonFinal},
  s11: {weeks: {}, end: satOut},
  s12: {weeks: stored, end: null},
};
const past = pastSeasons({memberId, seasons}, 's12');
assert.deepEqual(
  past.map(({number, honours: [top]}) => [number, top.kind]),
  [
    [10, 'champion'],
    [9, 'playoffs'],
  ],
);
assert.deepEqual(earned(past[1].honours), ['playoffs', 'allIn', 'longshot', 'parlay', 'bestWeek']);
assert.deepEqual(pastSeasons(null, 's12'), [], 'no history yet');
console.log('Passed model-progress');
