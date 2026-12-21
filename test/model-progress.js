// How a bet is doing right now (src/model/progress.ts) and what a season earns (src/model/honours.ts).
import assert from 'node:assert/strict';
import {earlierBets} from '../src/app/sample/history.ts';
import {seasonHonours, seasonWeeks} from '../src/model/honours.ts';
import {isBetLive, legProgress, pointsNeeded, pointsToSpare} from '../src/model/progress.ts';
import {propProgress, propWords} from '../src/model/propProgress.ts';
import {downWords, isInRedZone, lineToGain, runnersBetween, spotWords, yardsToGoal} from '../src/model/situation.ts';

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

// a prop, from the player's number so far
const propLeg = (side, line, stat, more = {}) => ({...leg('playerProp', side, line), prop: {stat}, ...more});
for (const [one, stats, unit, words] of [
  [propLeg('over', 24.5, 'points'), {points: 18}, 'of 24.5 points', 'Needs 7 more'],
  [propLeg('over', 24, 'points'), {points: 24}, 'of 24 points', 'On the number'],
  [propLeg('over', 24.5, 'points'), {points: 25}, 'of 24.5 points', 'Got there'],
  [propLeg('yes', 24.5, 'points'), {points: 18}, 'of 25 points', 'Needs 7 more'],
  [propLeg('under', 24.5, 'points'), {points: 18}, 'of 24.5 points', 'Room for 6 more'],
  [propLeg('under', 24.5, 'points'), {points: 25}, 'of 24.5 points', 'Over the number'],
  [propLeg('yes', null, 'anytimeTouchdown'), {anytimeTouchdown: 0}, 'touchdowns', 'Hasn’t scored yet'],
  [propLeg('yes', null, 'anytimeTouchdown'), {anytimeTouchdown: 1}, 'touchdown', 'Scored'],
]) {
  const progress = propProgress(one, stats);
  assert.deepEqual([progress.unit, propWords(one, progress)], [unit, words]);
}
assert.equal(propProgress(propLeg('over', 24.5, 'points'), {rebounds: 3}), null, 'a number that is not known');
assert.equal(propProgress(propLeg('over', 24.5, 'points'), null), null);
assert.equal(propProgress(propLeg('over', 24.5, 'points', {statValue: 30}), {points: 18}).value, 30, 'graded');
assert.equal(legProgress(propLeg('over', 24.5, 'points'), game('live', 1, 0), {points: 18}).state, 'behind');
assert.equal(legProgress(propLeg('under', 24.5, 'points'), game('live', 1, 0), {points: 18}).margin, 6.5);

// a drive, read from either side of the field
const teams = {home: {abbreviation: 'KC'}, away: {abbreviation: 'BUF'}};
const drive = (possession, down, distance, yardLine) => ({kind: 'football', possession, down, distance, yardLine});
assert.deepEqual(
  [downWords(drive('home', 3, 4, 84)), spotWords(drive('home', 3, 4, 84), teams)],
  ['3rd & 4', 'BUF 16'],
);
assert.equal(lineToGain(drive('home', 3, 4, 84)), 88);
assert.equal(yardsToGoal(drive('home', 3, 4, 84)), 16);
assert.equal(lineToGain(drive('away', 1, 10, 62)), 52);
assert.equal(downWords(drive('away', 1, 6, 6)), '1st & Goal');
assert.equal(lineToGain(drive('away', 1, 10, 6)), 0, 'the goal line');
assert.ok(isInRedZone(drive('away', 1, 10, 20)) && !isInRedZone(drive('away', 1, 10, 21)));
assert.equal(spotWords(drive('home', 1, 10, 50), teams), '50');

// the bases, between two looks
const on = (...bases) => ({onFirst: bases.includes(1), onSecond: bases.includes(2), onThird: bases.includes(3)});
for (const [before, after, runs, moves] of [
  [[], [1], 0, ['0-1']],
  [[1], [1], 0, ['1-1']],
  [[1], [1, 2], 0, ['1-2', '0-1']],
  [[1, 2], [1, 2, 3], 0, ['2-3', '1-2', '0-1']],
  [[1, 3], [2], 1, ['3-4', '1-2']],
  [[1, 3], [], 0, ['3-out', '1-out']],
  [[1, 2, 3], [], 4, ['3-4', '2-4', '1-4']],
  [[2], [1], 1, ['2-4', '0-1']],
])
  assert.deepEqual(
    runnersBetween(on(...before), on(...after), runs).map(({from, to}) => `${from}-${to ?? 'out'}`),
    moves,
  );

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
