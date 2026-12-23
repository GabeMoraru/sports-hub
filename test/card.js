// Run with Playwright. Today's card as it is used: a tap punches a side and asks the server, a changed mind is sent after
// it, a refusal takes it back; a card that is over is read once, and says nothing before.
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage, setAnimationSpeed} from './support/app.js';
import fakeData, {smallHub} from './support/store.js';

const browser = await launch({webgl: false});
const HOUR = 3_600_000;
try {
  const now = Date.now();
  const seed = smallHub(now);
  const team = seed.docs['games/401'].home;
  const cardGame = (gameId, more = {}) => ({
    ...{gameId, league: 'nfl', startsAt: now + 5 * HOUR, away: {...team, name: 'Bills'}, home: team, homeLine: -2.5},
    ...{result: 'open', score: null, takers: null, ...more},
  });
  const over = {result: 'home', score: {away: 10, home: 20}, startsAt: now - 20 * HOUR};
  const card = (id, endsAt, games, runsBefore = {}) => ({
    ...{id, weekId: 's-w1', postedAt: endsAt - 22 * HOUR, endsAt, games, runsBefore},
  });
  Object.assign(seed.docs, {
    'cards/2026-10-08': card('2026-10-08', now + 9 * HOUR, [
      cardGame('401'),
      cardGame('402'),
      cardGame('403', {startsAt: now - 1000}),
    ]),
    'cards/2026-10-07': card(
      '2026-10-07',
      now - 15 * HOUR,
      ['301', '302', '303'].map((id) => cardGame(id, {...over, takers: {home: ['u1'], away: ['u2']}})),
      {u1: 4, u2: 0},
    ),
    'cardTables/s-w1': {
      ...{weekId: 's-w1', opensAt: 1, isFinal: false, carried: []},
      rows: [{memberId: 'u1', right: 3, wrong: 0, run: 7, bestRun: 7}],
    },
  });
  const page = await newPhonePage(browser);
  await setAnimationSpeed(page, 10);
  await page.addInitScript(fakeData, seed);
  await page.addInitScript('globalThis.paceScaleAtLoad = 0.05');
  await page.goto(await appUrl());
  await page.locator('#openCard').click();

  // yesterday's is read, a light at a time, and once
  await page.locator('.stamp').waitFor();
  assert.equal(await page.locator('.spot.lit').count(), 3);
  assert.ok(await page.getByText('3 of 3 right. That made 7 in a row.').isVisible());
  await page.evaluate(() => T.navigator.pop());
  await page.getByText('2 left to pick').waitFor();
  await page.locator('#openCard').click();
  await page.locator('.raceCard').nth(1).waitFor();
  assert.equal(await page.locator('#readAgain').count(), 0, 'not a second time');

  const sides = page.locator('.raceCard').first().locator('.side');
  const pressed = (index) => sides.nth(index).getAttribute('aria-pressed');
  await page.evaluate(() => {
    window.release = [];
    window.standIn.answers.pickCardSide = () => new Promise((resolve) => window.release.push(resolve));
  });
  await sides.nth(0).click();
  assert.equal(await pressed(0), 'true', 'shown before the server has answered');
  await sides.nth(1).click();
  await sides.nth(2).click();
  assert.deepEqual([await pressed(0), await pressed(1), await pressed(2)], ['false', 'true', 'true']);
  const asked = () =>
    page.evaluate(() => window.standIn.calls.filter(({name}) => name === 'pickCardSide').map(({input}) => input));
  await page.waitForFunction(() => window.release.length === 2);
  await page.evaluate(() => window.release.splice(0).forEach((resolve) => resolve()));
  await page.waitForFunction(() => window.release.length === 1);
  assert.deepEqual(
    (await asked()).filter(({gameId}) => gameId === '401').map(({side}) => side),
    ['away', 'home'],
    'one after another, the last word last',
  );
  await page.evaluate(() => {
    window.release.splice(0).forEach((resolve) => resolve());
    window.standIn.set('weeks/s-w1/cardPicks/u1', {memberId: 'u1', sides: {401: 'home', 402: 'away'}});
  });
  await page.waitForFunction(() => Object.keys(T.pendingSides).length === 0);
  assert.deepEqual([await pressed(1), await pressed(2)], ['true', 'true']);

  // too late: the hole closes, and the line says why
  await page.evaluate(() => {
    window.standIn.answers.pickCardSide = () => ({throw: {code: 'failed-precondition', details: {code: 'pickLocked'}}});
  });
  await sides.nth(3).click();
  await page.getByRole('alert').waitFor();
  assert.deepEqual([await pressed(2), await pressed(3)], ['true', 'false']);
  assert.ok((await sides.nth(4).isDisabled()) && (await sides.nth(5).isDisabled()), 'its game has started');
  assert.deepEqual(page.errors, []);
  console.log("Passed today's card: read once, picked, changed, refused");
} finally {
  await browser.close();
}
