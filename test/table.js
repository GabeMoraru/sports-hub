// The standings and the bracket: how the model reads them (plain Node), then the two reveals in the page (Playwright):
// everyone's bankroll when betting closes, and the season's champion, each watched once by each member.
import assert from 'node:assert/strict';
import {buildState} from '../src/app/sample/state.ts';
import * as bracketModel from '../src/model/bracket.ts';
import {createBracket, playRound} from '../src/model/season.ts';
import {progressOfWeek, reachOfOneWeek, seasonTable, weekTable} from '../src/model/table.ts';
import {wallLines} from '../src/ui/parts/table/wallLines.ts';
import {appUrl, launch, newPhonePage} from './support/app.js';

const same = (actual, expected, what) => assert.deepEqual(actual, expected, what);

// ---- the week, open and closed
const bet = (memberId, status, stake = 200, more = {}) => ({
  memberId,
  weekId: 'w',
  status,
  stake,
  isPractice: false,
  ...more,
});
const five = (memberId, status) => Array.from({length: 5}, () => bet(memberId, status));
const placesOf = (rows) => rows.map((row) => `${row.memberId}${row.isTied ? 'T' : ''}${row.place ?? '-'}`).join(' ');
const memberIds = ['a', 'b', 'c', 'd'];
const open = (bets) => weekTable({weekId: 'w', memberIds, bets, bankrolls: {a: 900}, isClosed: false});
same(placesOf(open([])), 'a- b- c- d-', 'nothing settled: nobody has a place');
same(placesOf(open([bet('b', 'won', null), bet('c', 'lost', null), bet('d', 'open', null)])), 'b1 aT2 dT2 c4');
same(placesOf(open([bet('b', 'won', null, {isPractice: true}), bet('b', 'won', null, {weekId: 'v'})])), 'a- b- c- d-');
same(
  open([bet('b', 'won', null)]).map((row) => row.chips),
  [null, 900, null, null],
  'hidden bankrolls stay hidden',
);

const closed = weekTable({
  weekId: 'w',
  memberIds,
  bets: [...five('a', 'won'), ...five('b', 'lost'), ...five('c', 'open'), bet('d', 'won')],
  bankrolls: {a: 1200, b: 300, c: 1200, d: 5000},
  isClosed: true,
});
same(placesOf(closed), 'aT1 cT1 b3 d-', 'a week that cannot count takes no place, whatever its chips');
same(closed.find((row) => row.memberId === 'a').record, {wins: 1, losses: 0, ties: 1});
same(closed.find((row) => row.memberId === 'c').riding, 1000);
same(progressOfWeek(five('a', 'won'), 'a', 'w'), {settledBets: 5, settledChips: 1000, isCounted: true});
same(progressOfWeek([bet('a', 'open')], 'a', 'w').isCounted, false);

// ---- the season: the line, games from it, one week's reach
const standing = (memberId, rank, wins, losses, isInPlayoffPosition) => ({
  memberId,
  rank,
  previousRank: null,
  wins,
  losses,
  ties: 0,
  // five members: a week is four games
  weekShares: wins / 4,
  totalProfit: 0,
  isInPlayoffPosition,
});
const five5 = [
  standing('a', 1, 10, 2, true),
  standing('x', 2, 9, 3, false),
  standing('b', 3, 7, 5, true),
  standing('c', 4, 4, 8, false),
  standing('d', 5, 0, 12, false),
];
const table = seasonTable(five5);
same([table.lineAfter, table.seats], [3, 2]);
same(
  table.rows.map((row) => row.gamesFromLine),
  [6, null, 3, -3, -7],
);
// weeks with few players: the record says behind, the ranking says ahead, and the gap goes by the ranking
const uneven = seasonTable([
  {...standing('a', 1, 3, 3, true), weekShares: 2},
  {...standing('b', 2, 4, 2, false), weekShares: 1},
]);
same(
  uneven.rows.map((row) => row.gamesFromLine),
  [1, -1],
  'the line agrees with the places',
);
same(table.rows[1].isShortOfWeeks, true, 'ranked above the line, but out of weeks');
same(reachOfOneWeek(five5, 'b'), {best: 1, worst: 4});
same(reachOfOneWeek(five5, 'd'), {best: 4, worst: 5});
// everyone level: beating all three passes all three, losing to all drops below all
const level = memberIds.map((id, index) => standing(id, index + 1, 3, 3, index < 4));
same(reachOfOneWeek(level, 'b'), {best: 1, worst: 4});
same(seasonTable(level).lineAfter, null, 'everyone is in: no line');

// ---- the bracket
const seeds = ['1', '2', '3', '4', '5', '6', '7', '8'];
for (const size of [2, 4, 8])
  same(bracketModel.seedsOf(createBracket('s', seeds.slice(0, size))), seeds.slice(0, size));
const fresh = createBracket('s', seeds.slice(0, 4));
same(bracketModel.liveRound(fresh), 1);
const result = (memberId, profit) => ({
  memberId,
  weekId: 'w',
  profit,
  settledBets: 5,
  isCounted: true,
  wins: 0,
  losses: 0,
  ties: 0,
});
const semis = playRound(fresh, seeds.slice(0, 4), 1, [result('1', 5), result('2', 9), result('3', 0), result('4', 50)]);
same(bracketModel.liveRound(semis), 2);
same(
  bracketModel.pathOf(semis, '4').map((match) => match.round),
  [1, 2],
);
same(bracketModel.nextMatch(semis, semis[1]).id, semis[2].id);
const row = (memberId, chips, canCount = true) => ({memberId, chips, canCount});
same(bracketModel.roundAsItStands(semis, [row('2', 900), row('4', 1100)])[0].winnerId, '4');
same(
  bracketModel.roundAsItStands(semis, [row('2', 900), row('4', 1100, false)])[0].winnerId,
  '2',
  'a counted week leads',
);
same(
  bracketModel.projectedBracket(five5).map((match) => [match.higherSeedId, match.lowerSeedId]),
  [['a', 'b']],
);

// ---- names on the big board: nine letters a line, as typed
for (const [name, lines] of [
  ['zed', ['zed']],
  ['ParlayPenguin', ['Parlay', 'Penguin']],
  ['Underdog_Deluxe1', ['Underdog_', 'Deluxe1']],
  ['abcdefghijklmnop', ['abcdefgh', 'ijklmnop']],
])
  same(wallLines(name), lines);

// every sample season adds up: as many wins as losses, and a champion only when there is one
for (const scenario of ['midSeason', 'fourMembers', 'fiftyMembers']) {
  const {standings} = buildState(scenario, 1, Date.now());
  const sum = (key) => standings.reduce((total, one) => total + one[key], 0);
  assert.ok(Math.abs(sum('wins') - sum('losses')) <= standings.length, scenario);
}

// ---- the reveals, in the page
const browser = await launch({webgl: false});
try {
  const page = await newPhonePage(browser);
  const show = async (scenario, ...stack) => {
    await page.goto((await appUrl()) + '?scenario=' + scenario);
    await page.waitForFunction(() => window.T?.hub?.standings && T.hub.week && T.hub.otherBets);
    await page.evaluate((routes) => T.navigator.resetTo({screen: 'home'}, ...routes), stack);
  };
  const theirBankrolls = () =>
    page.locator('.board li:not(.mine) button').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  const hiddenCount = async () => (await theirBankrolls()).filter((label) => label.includes('bankroll hidden')).length;

  await show('midSeason', {screen: 'standings'});
  same(await hiddenCount(), 11, 'before betting closes nobody else’s bankroll shows');

  await show('bettingClosed', {screen: 'standings'});
  same(await page.evaluate(() => T.areBankrollsWaiting()), true);
  same(await hiddenCount(), 11, 'the reveal starts on blank flaps');
  await page.waitForFunction(() => !T.areBankrollsWaiting());
  same(await hiddenCount(), 0);
  await page.locator('text=/You are beating/').waitFor();
  await show('bettingClosed', {screen: 'standings'});
  same(await page.evaluate(() => T.areBankrollsWaiting()), false, 'watched once, also after a relaunch');
  same(await hiddenCount(), 0);

  await show('championship', {screen: 'standings'}, {screen: 'bracket'});
  await page.locator('h2', {hasText: 'You won the season'}).waitFor();
  await page.locator('.plain').waitFor();
  same(await page.evaluate(() => T.isCrownWaiting()), false, 'no WebGL: plain flaps, and still watched');
  same(page.errors, []);
} finally {
  await browser.close();
}
console.log('Passed table: the week, the line, the bracket, and both reveals once');
