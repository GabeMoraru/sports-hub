// Run in Node: why a bet won or lost, in words (src/model/reasons.ts), one case per kind of ending.
import assert from 'node:assert/strict';
import {betReason, legReason, legStandingNow} from '../src/model/reasons.ts';
import {gradeLeg} from '../src/model/settlement.ts';
import {makeGame} from './support/model.js';

// Patriots at Chiefs
const game = (awayScore, homeScore, more = {}) => makeGame('g', {state: 'final', awayScore, homeScore, ...more});
const leg = (marketKind, side, line, more = {}) => ({
  gameId: 'g',
  league: 'nfl',
  marketKind,
  phase: 'pregame',
  side,
  line,
  prop: null,
  gameLabel: 'NE @ KC',
  ...more,
});
const graded = (one, final) => ({...one, result: gradeLeg(one, {...final, players: null})});
const prop = (side, line, stat, result) =>
  leg('playerProp', side, line, {prop: {playerId: 'p', playerName: 'Sam Carter', teamId: 'KC', stat}, result});

for (const [one, final, words] of [
  [leg('spread', 'home', -3.5), game(24, 31), 'Chiefs by 7, and you needed 4'],
  [leg('spread', 'home', -3), game(24, 31), 'Chiefs by 7, and you needed 4'],
  [leg('spread', 'home', -3.5), game(24, 27), 'Chiefs by 3, and you needed 4'],
  [leg('spread', 'home', -3.5), game(31, 24), 'Patriots by 7, and you needed Chiefs by 4'],
  [leg('spread', 'home', -3.5), game(20, 20), 'It ended level, and you needed Chiefs by 4'],
  [leg('spread', 'home', -3), game(24, 27), 'Decided by exactly 3'],
  [leg('spread', 'away', 3.5), game(24, 27), 'Patriots lost by 3, and you had 3.5 points'],
  [leg('spread', 'away', 3.5), game(24, 31), 'Patriots lost by 7, and you had 3.5 points'],
  [leg('spread', 'away', 3.5), game(27, 24), 'Patriots won by 3, and you had 3.5 points'],
  [leg('spread', 'away', 1, {league: 'mlb'}), game(4, 4), 'It ended level, and you had 1 run'],
  [leg('spread', 'home', 0), game(24, 31), 'Chiefs won, 31-24'],
  [leg('moneyline', 'away', null), game(24, 31), 'Patriots lost, 31-24'],
  [leg('moneyline', 'home', null), game(20, 20), 'It ended level, 20-20'],
  [leg('total', 'over', 47.5), game(24, 31), '55 points, and you needed 48'],
  [leg('total', 'over', 47.5), game(20, 21), '41 points, and you needed 48'],
  [leg('total', 'under', 47), game(20, 21), '41 points, and you needed 46 or fewer'],
  [leg('total', 'under', 7.5, {league: 'mlb'}), game(5, 4), '9 runs, and you needed 7 or fewer'],
  [leg('total', 'over', 47), game(20, 27), 'Exactly 47 points'],
])
  assert.equal(legReason(graded(one, final), final), words);

const had = (statValue, one) => ({...one, statValue});
for (const [one, words] of [
  [prop('over', 27.5, 'points', 'won'), 'Sam Carter got to 28 points'],
  [prop('over', 27.5, 'points', 'lost'), 'Sam Carter fell short of 28 points'],
  [prop('yes', 24.5, 'points', 'won'), 'Sam Carter got to 25 points'],
  [prop('under', 27.5, 'points', 'lost'), 'Sam Carter went over 27.5 points'],
  [prop('under', 27, 'points', 'push'), 'Sam Carter finished on exactly 27 points'],
  [prop('yes', null, 'anytimeTouchdown', 'lost'), 'Sam Carter didn’t score'],
  [prop('over', 27.5, 'points', 'void'), 'Sam Carter didn’t play'],
  [prop('yes', null, 'homeRuns', 'won'), 'Sam Carter hit a home run'],
  // with the player's own number, kept since it was graded
  [had(24, prop('over', 27.5, 'points', 'lost')), 'Sam Carter had 24 points, and you needed 28'],
  [had(31, prop('over', 27.5, 'points', 'won')), 'Sam Carter had 31 points, and you needed 28'],
  [had(1, prop('yes', 1.5, 'threes', 'lost')), 'Sam Carter had 1 three, and you needed 2'],
  [had(31, prop('under', 27.5, 'points', 'lost')), 'Sam Carter had 31 points, and you needed 27 or fewer'],
  [had(27, prop('under', 27, 'points', 'push')), 'Sam Carter finished on exactly 27 points'],
  // a number that contradicts the grade is not said
  [had(31, prop('over', 27.5, 'points', 'lost')), 'Sam Carter fell short of 28 points'],
])
  assert.equal(legReason(one, game(24, 31)), words);

const chiefs = (result) => leg('spread', 'home', -3.5, {result});
assert.equal(legReason(chiefs('void'), makeGame('g', {state: 'postponed'})), 'NE @ KC was postponed');
assert.equal(
  legReason({...chiefs('void'), phase: 'live'}, game(24, 31)),
  'Placed after the score, so it was called off',
);
// a score that contradicts the grade, or none at all, is never explained
assert.equal(legReason(chiefs('lost'), game(24, 31)), 'Graded a loss');
assert.equal(legReason(chiefs('won'), null), 'Graded a win');

const gameById = () => game(24, 27);
const parlay = (status, ...results) => betReason({status, legs: results.map(chiefs)}, gameById);
assert.equal(parlay('won', 'won', 'won', 'won'), 'All 3 legs hit');
assert.equal(parlay('won', 'won', 'won'), 'Both legs hit');
assert.equal(parlay('won', 'won', 'won', 'push'), '2 of 3 legs hit, and the rest dropped off the ticket');
assert.equal(parlay('lost', 'won', 'lost', 'open'), '1 of 3 legs hit. Chiefs by 3, and you needed 4');
assert.equal(parlay('push', 'push', 'void'), 'No leg won and none lost');
assert.equal(parlay('void', 'void', 'void'), 'Every leg was called off');
assert.equal(
  betReason({status: 'rejected', legs: [chiefs('open')]}, gameById),
  'The line locked before your bet was in',
);

// ---- while the game is on
const now = game(17, 20, {state: 'live'});
for (const [one, words] of [
  [leg('spread', 'home', -2.5), 'Covering by 0.5'],
  [leg('spread', 'home', -3), 'On the number'],
  [leg('spread', 'home', -6.5), 'Short by 3.5'],
  [leg('moneyline', 'away', null), 'Behind by 3'],
  [leg('total', 'over', 47.5), 'Needs 11 more points'],
  [leg('total', 'over', 36.5), 'Over, with 37 points'],
  [leg('total', 'under', 38.5), 'Room for 1 more point'],
  [leg('total', 'under', 36.5), 'Went over, with 37 points'],
  [prop('over', 27.5, 'points', 'open'), null],
])
  assert.equal(legStandingNow(one, now), words);
assert.equal(legStandingNow(leg('moneyline', 'home', null), makeGame('g')), null);
console.log('Passed model-reasons: every ending has its words, and none contradicts its score');
