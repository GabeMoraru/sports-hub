// The home stretch: its rules (plain Node), then its night in the page (Playwright): the week run from level once, a score
// that moves the places, what one play would do, and the winner when the last bet settles.
import assert from 'node:assert/strict';
import {
  betIfEndedNow,
  placeChanges,
  playOf,
  playsIn,
  stretchField,
  stretchPhase,
  weekReplay,
  withPlay,
} from '../src/model/stretch.ts';
import {appUrl, launch, newPhonePage} from './support/app.js';

const same = (actual, expected, what) => assert.deepEqual(actual, expected, what);

// ---- an open bet, if it ended now
const game = {id: 'g', league: 'nfl', state: 'live', homeScore: 17, awayScore: 20};
const later = {id: 'h', league: 'nfl', state: 'scheduled', homeScore: null, awayScore: null};
const games = {gameOf: (id) => ({g: game, h: later})[id] ?? null, statsOf: () => null};
const leg = (marketKind, side, line = null, more = {}) => ({
  gameId: 'g',
  marketKind,
  side,
  line,
  price: 100,
  prop: null,
  result: 'open',
  ...more,
});
const bet = (memberId, legs, more = {}) => ({memberId, legs, stake: 100, status: 'open', boostPercent: 0, ...more});
const nowOf = (...legs) => betIfEndedNow(bet('a', legs), games);
const ahead = leg('moneyline', 'away');
const behind = leg('moneyline', 'home');
const level = leg('spread', 'home', 3);
const prop = leg('playerProp', 'over', 20.5, {prop: {stat: 'rushingYards'}});
same(nowOf(ahead), {state: 'winning', returns: 200});
same(nowOf(behind), {state: 'losing', returns: 0});
same(nowOf(level), {state: 'level', returns: 100});
same(nowOf(prop), {state: 'riding', returns: 100}, 'a player whose number is not known: neither won nor lost');
same(nowOf({...ahead, gameId: 'h'}), {state: 'riding', returns: 100}, 'a game to come');
same(nowOf(ahead, ahead), {state: 'winning', returns: 400});
same(nowOf(ahead, level), {state: 'winning', returns: 200}, 'a leg on the number drops out');
same(nowOf(ahead, prop), {state: 'riding', returns: 100}, 'a parlay is not won before all of it is');
same(nowOf(prop, behind), {state: 'losing', returns: 0}, 'one leg behind is enough');

// ---- the field: settled and now, kept apart
const row = (memberId, profit, riding, canCount = true) => ({memberId, profit, riding, canCount});
const rows = [row('a', 50, 100), row('b', 40, 100), row('c', 40, 0), row('d', 900, 0, false), row('e', null, 0)];
const bets = [bet('a', [behind]), bet('b', [ahead])];
const field = stretchField(rows, bets, games);
const lineOf = (runners) =>
  runners.map(({memberId, place, isTied, settled, now}) => `${memberId}${isTied ? 'T' : ''}${place} ${settled}>${now}`);
same(lineOf(field), ['b1 40>140', 'c2 40>40', 'a3 50>-50', 'dnull 900>900'], 'a week that can’t count has no place');
const scored = {...games, gameOf: () => withPlay(game, {side: 'home', points: 7})};
const after = stretchField(rows, bets, scored);
same(lineOf(after).slice(0, 3), ['a1 50>150', 'c2 40>40', 'b3 40>-60']);
same(placeChanges(field, after), [
  {memberId: 'a', from: 3, to: 1},
  {memberId: 'b', from: 1, to: 3},
]);
same(playsIn(game).length, 4);
same([playOf(game, 7), playOf(game, 3), playOf(game, 2)], ['touchdown', 'field goal', null]);

// ---- the week from level: it lands on the settled profit, whatever the bets add up to
const settledBets = [1, 2, 3, 4].map((at) =>
  bet('a', [], {status: at % 2 ? 'won' : 'lost', payout: 190, settledAt: at, isPractice: false}),
);
const steps = weekReplay([{memberId: 'a', settled: -25}], settledBets, 3);
same(
  steps.map((step) => step.profits.a),
  [-10, 80, -25],
);
same(weekReplay([{memberId: 'a', settled: 0}], [], 3), []);

same(stretchPhase(bets, games.gameOf), 'racing');
same(
  stretchPhase(bets, () => ({...game, state: 'final'})),
  'settling',
);
same(stretchPhase(settledBets, games.gameOf), 'over');

// ---- the night
const browser = await launch({webgl: false});
const url = await appUrl();
/** `pace`: 500 holds the night still, a small one plays it to its end in seconds */
async function openNight(scenario, pace, options) {
  const page = await newPhonePage(browser, options);
  await page.addInitScript((scale) => (globalThis.paceScaleAtLoad = scale), pace);
  await page.goto(`${url}?scenario=${scenario}`);
  await page.waitForFunction(() => window.T?.hub.status === 'ready');
  // everyone's bets have been turned over: until then Home leads there first
  await page.evaluate(() => T.markWatched('turnover ' + T.hub.week.id));
  return page;
}
const headline = (page, words) =>
  page.waitForFunction((text) => document.querySelector('.headline')?.textContent.includes(text), words, {
    timeout: 20000,
  });

const page = await openNight('mondayNight', 500);
const link = page.locator('#openStretch');
assert.doesNotMatch(await link.textContent(), /[+-]\d/, 'the way in never says how it stands');
await link.click();
await headline(page, 'Everyone starts level');
await page.locator('#skipReplay').click();
await headline(page, 'If it ended now');
same(await page.evaluate(() => T.areBankrollsWaiting()), false, 'the table need not turn over again');
const rowsShown = page.locator('#screen-stretch ol button');
same(await rowsShown.count(), 12);
assert.match(await rowsShown.first().getAttribute('aria-label'), /as it stands.*if the games ended now.*settled/);

// a play that is only asked about says so, and is taken back by a second tap
const touchdown = page.locator('.plays button').last();
await touchdown.click();
await headline(page, 'What if: KC touchdown');
assert.match(await page.locator('.runner').textContent(), /Would be winning/);
await touchdown.click();
await headline(page, 'If it ended now');

// a real one is news
await page.evaluate(() => (T.hub.games['nfl-buf-kc'].homeScore += 7));
await headline(page, 'Chiefs touchdown');

// left and opened again, the week is not run a second time
await page.locator('#leaveStretch').click();
await page.locator('#openStretch').click();
await headline(page, 'If it ended now');
same(page.errors, []);
await page.context().close();

// to the end by itself: the last game, the last bets, the winner
const night = await openNight('mondayNight', 0.03);
await night.locator('#openStretch').click();
await headline(night, 'ChalkWitch wins');
await night.getByText('See the standings').waitFor();
assert.match(await night.locator('.finish').textContent(), /2nd\s*You\s*\+403/);
same(night.errors, []);
await night.context().close();

const duel = await openNight('mondayNightPlayoffs', 500, {reducedMotion: 'reduce'});
await duel.evaluate(() => T.navigator.push({screen: 'stretch'}));
await headline(duel, 'If it ended now');
same(await duel.locator('#screen-stretch ol button').count(), 2, 'a match is a duel of two');
await duel.locator('#nextMatch').click();
await duel.getByText('Match 2 of 2').waitFor();
same(duel.errors, []);
await browser.close();
