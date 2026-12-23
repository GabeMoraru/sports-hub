// Run in Node: how big a win is (src/model/winSize.ts), a leg against its line (legCover.ts), and how a run of waiting
// results is dealt (resultsDeal.ts).
import assert from 'node:assert/strict';
import {isPhotoFinish, legCover} from '../src/model/legCover.ts';
import {payoutOf} from '../src/model/odds.ts';
import {dealResults, MOST_SHOWN_ONE_BY_ONE, MOST_SHOWS_IN_A_RUN} from '../src/model/resultsDeal.ts';
import {gradeLeg} from '../src/model/settlement.ts';
import {placedSizeOf} from '../src/model/placedSize.ts';
import {betProfit, eventWords, ridingAfter, winSizeOf} from '../src/model/winSize.ts';
import {makeGame} from './support/model.js';

let made = 0;
const bet = (stake, prices, more = {}) => ({
  id: `bet-${++made}`,
  status: 'won',
  stake,
  boostPercent: 0,
  isAllIn: false,
  isPractice: false,
  legs: prices.map((price) => ({price, result: 'won'})),
  payout: payoutOf(stake, prices, more.boostPercent ?? 0),
  ...more,
});

// ---- how big a win is
for (const [one, size, why] of [
  [bet(25, [-160]), 'nod', 'a small favorite'],
  [bet(100, [-110]), 'nod', 'a normal win'],
  [bet(110, [-110]), 'payday', 'a hundred won'],
  [bet(25, [300]), 'payday', 'a long price on the smallest stake'],
  [bet(25, [400]), 'event', 'a longshot with a hundred won'],
  [bet(250, [120]), 'event', 'three hundred won'],
  [bet(25, [-110, -110, -110, -110]), 'event', 'four legs'],
  [bet(40, [-400], {isAllIn: true}), 'event', 'an All In, whatever it paid'],
  [bet(500, [900], {isPractice: true}), 'nod', 'practice'],
  [bet(500, [900], {status: 'lost'}), null, 'a loss'],
  [bet(500, [900], {status: 'push'}), null, 'a push'],
])
  assert.equal(winSizeOf(one), size, why);
// ---- a bet as it is placed, by the same marks: what it risks, or what it would win
for (const [stake, price, size, why, isAllIn = false] of [
  [25, -110, 'small', 'the smallest single'],
  [75, 120, 'small', 'less than a hundred at stake and to win'],
  [100, -400, 'solid', 'a tenth of the week, whatever it wins'],
  [50, 220, 'solid', 'a hundred to win'],
  [200, -110, 'big', 'a fifth of the week'],
  [25, 2973, 'big', 'small chips on a long parlay'],
  [1000, -110, 'allIn', 'its own show', true],
])
  assert.equal(placedSizeOf({stake, price, isAllIn}), size, why);

assert.equal(betProfit(bet(110, [-110])), 100);
assert.equal(betProfit(bet(50, [900], {status: 'lost'})), -50);
assert.equal(betProfit(bet(50, [900], {status: 'void'})), 0);

assert.deepEqual(eventWords(bet(1000, [-110], {isAllIn: true})), ['ALL IN', 'HIT']);
assert.deepEqual(eventWords(bet(25, [100, 100, 100])), ['3 FOR 3', '+700']);
assert.deepEqual(eventWords(bet(25, [900])), ['+900', 'HIT']);
assert.deepEqual(eventWords(bet(750, [150])), ['PAID', '1,875']);
// a leg that pushed is not one of those that hit
const pushed = bet(50, [100, 100], {legs: ['won', 'push', 'won'].map((result) => ({price: 100, result}))});
assert.deepEqual(eventWords(pushed), ['2 FOR 2', '+300']);
assert.deepEqual(
  [0, 1, 2, 3].map((legs) => ridingAfter(pushed, legs)),
  [50, 100, 100, 200],
);
assert.equal(ridingAfter(pushed, 3), pushed.payout, 'what rides at the end is what is paid');

// ---- a leg against its line. Patriots at Chiefs
const game = (awayScore, homeScore) => makeGame('g', {state: 'final', awayScore, homeScore});
const cover = (marketKind, side, line, final, more = {}) => {
  const leg = {gameId: 'g', league: 'nfl', marketKind, side, line, prop: null, ...more};
  return legCover({...leg, result: more.result ?? gradeLeg(leg, {...final, players: null})}, final);
};
for (const [one, line, words, isPast] of [
  [cover('spread', 'home', -3, game(24, 31)), '-3', 'Covered by 4', true],
  [cover('spread', 'home', -7.5, game(24, 31)), '-7.5', 'Short by 0.5', false],
  [cover('spread', 'away', 7.5, game(24, 31)), '+7.5', 'Covered by 0.5', true],
  [cover('moneyline', 'away', null, game(24, 31)), 'Win', 'Lost by 7', false],
  [cover('total', 'over', 47.5, game(24, 31)), '47.5', 'Over by 7.5', true],
  [cover('total', 'over', 60.5, game(24, 31)), '60.5', 'Short by 5.5', false],
  [cover('total', 'under', 60.5, game(24, 31)), '60.5', 'Under by 5.5', false],
  [cover('total', 'under', 47.5, game(24, 31)), '47.5', 'Over by 7.5', true],
]) {
  assert.equal(one.line, line);
  assert.equal(one.words, words);
  assert.equal(one.reach > 1, isPast, `${line} ${words}`);
}
assert.equal(cover('total', 'over', 55, game(24, 31)).reach, 1, 'a push is on the line');
assert.equal(cover('spread', 'home', -3, game(24, 31), {result: 'lost'}), null, 'a score that disagrees says nothing');
assert.equal(legCover({marketKind: 'total', side: 'over', line: 47.5, result: 'won'}, null), null, 'no game known');
const passing = {prop: {stat: 'passingYards'}, result: 'won'};
assert.equal(cover('playerProp', 'yes', 25, null, {...passing, statValue: 25}).words, 'Got there');
assert.equal(cover('playerProp', 'yes', 25, null, {...passing, statValue: 31}).words, 'Over by 6');
assert.equal(cover('playerProp', 'over', 274.5, null, {...passing, statValue: 280}).words, 'Over by 5.5');
assert.equal(cover('playerProp', 'over', 274.5, null, passing), null, 'an old bet kept no number');
assert.ok(isPhotoFinish(cover('spread', 'away', 7.5, game(24, 31))));
assert.ok(!isPhotoFinish(cover('total', 'over', 40.5, game(24, 31))));

// ---- a run of them
const few = [bet(25, [-160]), bet(25, [900]), bet(50, [100], {status: 'lost'})];
assert.deepEqual(dealResults(few), {run: [], shows: few});
const lost = Array.from({length: 20}, () => bet(50, [-110], {status: 'lost'}));
const wins = [bet(40, [-300], {isAllIn: true}), bet(150, [-110]), bet(25, [900]), bet(120, [-110]), bet(30, [-110])];
const {run, shows} = dealResults([...lost, ...wins]);
assert.equal(shows.length, MOST_SHOWS_IN_A_RUN);
assert.deepEqual(shows, [wins[1], wins[0], wins[2]], 'the paydays before the events, the biggest event last');
assert.equal(run.length + shows.length, lost.length + wins.length, 'every result is dealt once');
assert.deepEqual(dealResults(lost.slice(0, MOST_SHOWN_ONE_BY_ONE + 1)).shows, [], 'a losing run has no show in it');
console.log('Passed model-results: win sizes, legs against their lines, how a run is dealt');
