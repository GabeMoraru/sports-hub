// The standings and the bracket: how the model reads them (plain Node), then the two reveals in the page (Playwright):
// everyone's profit when betting closes, and the season's champion, each watched once by each member.
import assert from 'node:assert/strict';
import {earlierBets} from '../src/app/sample/history.ts';
import {buildState} from '../src/app/sample/state.ts';
import * as bracketModel from '../src/model/bracket.ts';
import {createBracket, playRound} from '../src/model/season.ts';
import {profitAsItStands, reachOfOneWeek, seasonTable, weekTable} from '../src/model/table.ts';
import {clinchMoments, lampsAlong} from '../src/ui/parts/crowning/clinchMoments.ts';
import {wallLines} from '../src/ui/scenes/nameLines.ts';
import {appUrl, launch, newPhonePage} from './support/app.js';

// the sample's games start on the half hour, whenever the app is opened
const oddMinute = buildState('longNames', 1, Date.parse('2026-12-22T20:52:17Z'));
const sampleStarts = [
  ...oddMinute.world.games.values().map(({startsAt}) => startsAt),
  ...earlierBets(oddMinute.now, 6).flatMap(({legs}) => legs.map(({gameStartsAt}) => gameStartsAt)),
];
assert.ok(
  sampleStarts.length > 0 && sampleStarts.every((at) => at % 1_800_000 === 0),
  'a sample game at an odd minute',
);

const same = (actual, expected, what) => assert.deepEqual(actual, expected, what);

// ---- the week, open and closed
const bet = (memberId, status, stake = 200, more = {}) => ({
  memberId,
  weekId: 'w',
  status,
  stake,
  isPractice: false,
  legs: [{price: -110}],
  ...more,
});
const five = (memberId, status) => Array.from({length: 5}, () => bet(memberId, status));
const placesOf = (rows) => rows.map((row) => `${row.memberId}${row.isTied ? 'T' : ''}${row.place ?? '-'}`).join(' ');
const memberIds = ['a', 'b', 'c', 'd'];
const open = (bets) =>
  weekTable({weekId: 'w', memberIds, bets, bankrolls: {a: 900}, bettingClosesAt: Infinity, isClosed: false});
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
  bankrolls: {a: 1200, b: 300, c: 200, d: 5000},
  bettingClosesAt: Infinity,
  isClosed: true,
});
same(placesOf(closed), 'aT1 cT1 b3 d-', 'a week that cannot count takes no place, whatever its chips');
same(closed.find((row) => row.memberId === 'a').record, {wins: 1, losses: 0, ties: 1});
same(closed.find((row) => row.memberId === 'c').riding, 1000);

// chips riding are neither won nor lost: 420 left with 250 riding is 330 down, not 580
same(profitAsItStands({chips: 420, riding: 250}), -330);
same(profitAsItStands({chips: 1210, riding: 0}), 210, 'nothing riding: the final profit');
const riding = weekTable({
  weekId: 'w',
  memberIds: ['a', 'b'],
  bets: [...five('a', 'lost'), ...five('b', 'lost'), bet('b', 'open', 250)],
  bankrolls: {a: 500, b: 420},
  bettingClosesAt: Infinity,
  isClosed: true,
});
same(placesOf(riding), 'b1 a2', 'the bigger profit leads, whoever holds more chips');
same(
  riding.map((row) => row.profit),
  [-330, -500],
);
const secretStake = weekTable({
  weekId: 'w',
  memberIds: ['a'],
  bets: [bet('a', 'open', null)],
  bankrolls: {a: 500},
  bettingClosesAt: Infinity,
  isClosed: true,
});
same(secretStake[0].profit, null, 'a stake still hidden: no profit is made up');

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
const row = (memberId, profit, canCount = true) => ({memberId, profit, canCount});
same(bracketModel.roundAsItStands(semis, [row('2', -100), row('4', 100)])[0].winnerId, '4');
same(
  bracketModel.roundAsItStands(semis, [row('2', -100), row('4', 100, false)])[0].winnerId,
  '2',
  'a counted week leads',
);
same(
  bracketModel.roundAsItStands(semis, [row('2', -100), row('4', null)])[0].winnerId,
  null,
  'nobody leads a match with a profit still unknown',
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

// ---- the clinch: getting into the playoffs takes about four seconds, a round won about half of that
const [gotIn, wentOn] = [clinchMoments(true, 6, 18), clinchMoments(false, 6, 2)];
assert.ok(gotIn.locks < 4500 && wentOn.locks < gotIn.locks * 0.6, `${gotIn.locks} and ${wentOn.locks} ms`);
same(
  lampsAlong(
    [
      [0, 0],
      [0, 20],
      [20, 20],
    ],
    10,
  ),
  [
    [0, 5],
    [0, 15],
    [5, 20],
    [15, 20],
  ],
  'round a corner, as far apart',
);

// ---- the reveals, in the page
const browser = await launch({webgl: false});
try {
  const page = await newPhonePage(browser);
  const show = async (scenario, ...stack) => {
    await page.goto((await appUrl()) + '?scenario=' + scenario);
    await page.waitForFunction(() => window.T?.hub?.standings && T.hub.week && T.hub.otherBets);
    // every screen but Home comes a moment after it, and a reveal starts as its screen shows
    await page.evaluate(
      (routes) => T.loadEverythingLater().then(() => T.navigator.resetTo({screen: 'home'}, ...routes)),
      stack,
    );
  };
  const theirRows = () =>
    page.locator('.board li:not(.mine) button').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  const hiddenCount = async () => (await theirRows()).filter((label) => label.includes('profit hidden')).length;

  await show('midSeason', {screen: 'standings'});
  same(await hiddenCount(), 11, 'before betting closes nobody else’s profit shows');

  await show('bettingClosed', {screen: 'standings'});
  same(await page.evaluate(() => T.areBankrollsWaiting()), true);
  same(await hiddenCount(), 11, 'the reveal starts on blank flaps');
  await page.waitForFunction(() => !T.areBankrollsWaiting());
  same(await hiddenCount(), 0);
  await page.locator('text=/You are beating/').waitFor();
  await show('bettingClosed', {screen: 'standings'});
  same(await page.evaluate(() => T.areBankrollsWaiting()), false, 'watched once, also after a relaunch');
  same(await hiddenCount(), 0);

  // one number and one order on every tab, with chips still riding
  const numbers = await page.evaluate(() => {
    const table = T.weekRows();
    const home = T.myPlace();
    return {
      isRiding: table.some((row) => row.riding > 0 && row.place),
      table: Object.fromEntries(table.map((row) => [row.memberId, [row.place, row.profit]])),
      home: [home.place, home.profit],
      inTable: table.find((row) => row.memberId === T.hub.memberId),
      mine: [T.myWeek().profit, table.find((row) => row.memberId === T.hub.memberId).profit],
    };
  });
  assert.ok(numbers.isRiding, 'the sample has chips riding');
  same(numbers.home, [numbers.inTable.place, numbers.inTable.profit]);
  same(numbers.mine[0], numbers.mine[1], 'My bets says the same');
  const placedProfits = Object.values(numbers.table).flatMap(([place, profit]) => (place ? [[place, profit]] : []));
  same(
    placedProfits.toSorted((a, b) => a[0] - b[0]),
    placedProfits.toSorted((a, b) => b[1] - a[1]),
  );
  // a round won goes up on the bracket before the bracket itself is shown; once, and again when asked
  await show('playoffsClosed', {screen: 'standings'}, {screen: 'bracket'});
  await page.locator('#skipClinch').click();
  await page.locator('#screen-clinch h2', {hasText: 'You’re through to the semifinals'}).waitFor();
  same(await page.locator('#screen-clinch .unposted').count(), 0, 'skipped: every seed is up');
  await page.locator('#leaveClinch').click();
  await page.locator('#clinchAgain').click();
  await page.locator('#leaveClinch').click();
  await page.locator('#screen-clinch').waitFor({state: 'detached'});
  same(await page.evaluate(() => [T.isClinchWaiting(), !!T.beatWaiting()]), [false, true], 'Home still says it');
  // before everyone's profits have turned over, the bracket says nothing of theirs and names no leader
  await page.evaluate(() => {
    T.watchedReveals.value.ids = T.watchedReveals.value.ids.filter((id) => !id.includes('|week '));
  });
  await page.waitForFunction(() => !document.querySelector('.plate.live .leads'));
  const live = await page.locator('.plate.live .side').evaluateAll((all) => all.map((one) => one.ariaLabel));
  same(live.filter((label) => label.includes('profit hidden')).length, live.length - 1, 'only my own shows');
  const [held, turned] = await page.evaluate(() => {
    const theirs = () => T.myPlayoffs().match.players.find((one) => !one.isMe).profit;
    const before = theirs();
    T.markBankrollsWatched();
    return [before, theirs()];
  });
  same([held, turned === null], [null, false], 'my match waits for everyone’s profits to turn over');
  await page.locator('.plate.withMe.live').waitFor();
  const match = await page.evaluate(() => {
    const table = Object.fromEntries(T.weekRows().map((row) => [row.memberId, row.profit]));
    const players = T.myPlayoffs().match.players;
    const plate = [...document.querySelectorAll('.plate.withMe.live .side')].map((one) => one.ariaLabel);
    return {
      plate,
      home: players.map((one) => one.profit),
      table: players.map((one) => table[one.memberId]),
      heading: document.querySelector('.words h2').textContent,
      isMineAhead: players.find((one) => one.isMe).profit > players.find((one) => !one.isMe).profit,
    };
  });
  same(match.home, match.table);
  match.plate.forEach((label, side) =>
    assert.ok(
      label.includes(` ${match.home[side].toLocaleString('en-US')} chips`) ||
        label.includes(`+${match.home[side].toLocaleString('en-US')} chips`),
      label,
    ),
  );
  assert.match(match.plate[match.home[0] >= match.home[1] ? 0 : 1], /leads/);
  assert.match(match.heading, match.isMineAhead ? /You lead/ : /You trail/);

  await show('championship', {screen: 'standings'}, {screen: 'bracket'});
  const saysChampion = () => page.evaluate(() => /won the season|won it all/.test(document.body.textContent));
  await page.locator('#seeCrown').waitFor();
  same(await saysChampion(), false, 'the bracket does not say who won before the crowning has');
  await page.locator('#seeCrown').click();
  await page.locator('#screen-crowning h2', {hasText: 'You won season 3'}).waitFor();
  await page.locator('#screen-crowning li', {hasText: 'Beat ChalkWitch'}).waitFor();
  same(await page.evaluate(() => T.crownWaiting()), null, 'no WebGL: the flat cup, and still watched');
  await page.evaluate(() => T.navigator.pop());
  await page.locator('h2', {hasText: 'You won the season'}).waitFor();

  // a day later the next season has opened: Home still leads to the crowning, and says no name
  await show('seasonOverLost');
  await page.locator('#seeCrown').waitFor();
  same(await saysChampion(), false, 'nor does Home, its news included');
  await page.locator('#seeCrown').click();
  await page.locator('#screen-crowning h2', {hasText: 'ChalkWitch won season 3'}).waitFor();
  await page.locator('#screen-crowning h3', {hasText: 'You were one match away'}).waitFor();
  await page.locator('#leaveCrowning').click();
  await page.locator('[data-screen=home]').waitFor();
  same(await page.locator('#seeCrown').count(), 0, 'once');
  // and not again in a season's ten weeks, for two who share a phone
  const isStillWatched = await page.evaluate(() => {
    for (let mark = 0; mark < 160; mark++) T.markWatched('mark ' + mark);
    return T.crownWaiting() === null;
  });
  assert.ok(isStillWatched, 'the crowning would play again');
  same(page.errors, []);
} finally {
  await browser.close();
}
console.log('Passed table: the week, the line, the bracket, and both reveals once');
