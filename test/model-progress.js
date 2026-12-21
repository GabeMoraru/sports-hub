// How a bet is doing right now (src/model/progress.ts) and what a season earns (src/model/honours.ts).
import assert from 'node:assert/strict';
import {earlierBets} from '../src/app/sample/history.ts';
import {seasonHonours, seasonWeeks} from '../src/model/honours.ts';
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
const weeks = seasonWeeks(memberId, week, bets, true);
assert.deepEqual(
  weeks.map(({when}) => when),
  ['past', 'past', 'past', 'past', 'past', 'now', 'ahead'],
);
assert.equal(weeks[6].profit, null, 'a week ahead has no profit yet, not a profit of 0');
const best = Math.max(...weeks.filter((one) => one.isCounted).map((one) => one.profit));
const earned = (honours) => honours.filter((honour) => honour.isEarned).map((honour) => honour.kind);
const honours = seasonHonours(memberId, bets, weeks, []);
assert.deepEqual(earned(honours), ['bestWeek', 'longshot', 'parlay', 'allIn']);
assert.equal(honours[0].week.profit, best);

// with older bets missing, the oldest week at hand may be cut short: it is unknown, never a wrong number
const newest = bets.filter((bet) => bet.weekId !== 'sample-w1').slice(0, -1);
const partial = seasonWeeks(memberId, week, newest, false);
assert.deepEqual([partial[0].profit, partial[1].profit], [null, null]);
assert.equal(partial[2].profit, weeks[2].profit);

// nothing is earned by losing, or by a season with no bets
const lost = bets.filter((bet) => bet.status === 'lost');
assert.deepEqual(earned(seasonHonours(memberId, lost, seasonWeeks(memberId, week, lost, true), [])), []);
assert.deepEqual(earned(seasonHonours(memberId, [], seasonWeeks(memberId, week, [], true), [])), []);
console.log('Passed model-progress');
