// The Plate in the page (Playwright, without WebGL: the flat plate): Home for whoever is out of the bracket, its table,
// and the end of it, told once, after the crowning and never before. The rule itself: test/model-plate.js.
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage} from './support/app.js';

const same = (actual, expected, what) => assert.deepEqual(actual, expected, what);
const browser = await launch({webgl: false});
try {
  const page = await newPhonePage(browser);
  const show = async (scenario, ...stack) => {
    await page.goto((await appUrl()) + '?scenario=' + scenario);
    await page.waitForFunction(() => window.T?.hub?.standings && T.hub.week && T.hub.plate && T.hub.otherBets);
    await page.evaluate((routes) => {
      T.markBankrollsWatched();
      T.recapOffered.value = {weekId: T.hub.week.id};
      T.navigator.resetTo({screen: 'home'}, ...routes);
    }, stack);
  };
  const home = page.locator('[data-screen=home]');
  const says = (pattern) => page.evaluate((source) => new RegExp(source).test(document.body.textContent), pattern);

  // while it is played
  await show('plateStart');
  await home.locator('h2', {hasText: 'You play for the Plate'}).waitFor();
  await home.locator('.countedWeek', {hasText: 'for the Plate'}).waitFor();
  await show('plateLeading');
  await home.locator('#seePlate').click();
  await page.locator('#screen-plate h2', {hasText: /^You’re 1st of \d+$/}).waitFor();
  const others = await page
    .locator('#screen-plate li:not(.mine) button')
    .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  assert.ok(others.length > 10);
  assert.ok(
    others.every((label) => label.includes('this week hidden')),
    'nobody’s week shows before betting closes',
  );
  // as it stands, my place tells how everyone's week is going: not before their profits have turned over
  await show('plateClosed');
  const table = () => page.evaluate(() => [T.plateTable().isLive, T.myPlatePlace().place]);
  const [asLastWeek, asItStands] = await page.evaluate(() => {
    const mine = (rows) => rows.find((row) => row.memberId === T.hub.memberId).place;
    return [mine(T.hub.plate), mine(T.plateTable().rows)];
  });
  same(await table(), [true, asItStands]);
  await page.evaluate(() => void (T.watchedReveals.value.ids = []));
  same(await table(), [false, asLastWeek]);
  await show('plateClosed', {screen: 'plate'});
  await page.locator('#screen-plate h2', {hasText: 'as it stands'}).waitFor();
  await show('playoffs', {screen: 'standings'});
  await page.locator('#plateLink', {hasText: 'Everyone but the two finalists plays for it.'}).waitFor();
  same(await home.locator('text=You play for the Plate').count(), 0, 'nobody still in the bracket plays for it');

  // nobody to play for it
  await show('threePlayoffs');
  await home.locator('h2', {hasText: 'Out of the playoffs'}).waitFor();
  same(await page.evaluate(() => T.plateTable()), null);
  same(await says('the Plate'), false, 'without a Plate nothing speaks of one');

  // won: the crowning first, then the Plate, and no name before either
  for (const [scenario, headline] of [
    ['plateWon', /^You won the Plate$/],
    ['plateLost', /^(?!You).+ won the Plate$/],
  ]) {
    // the same season both times, so nothing watched may carry over
    await page.evaluate(() => localStorage.clear());
    await show(scenario);
    await page.locator('#seeCrown').waitFor();
    same(await page.locator('#seePlateWon').count(), 0, 'one thing at a time');
    same(await says('won the Plate'), false, 'nothing gives it away');
    same(await page.evaluate(() => T.plateHolderId()), null, 'nor does the nameplate');
    await page.locator('#seeCrown').click();
    await page.locator('#leaveCrowning').click();
    await page.locator('#seePlateWon', {hasText: 'Season 3’s Plate is won'}).waitFor();
    same(await says('won the Plate'), false, 'still no name');
    await page.locator('#seePlateWon').click();
    await page.locator('#screen-plateWon h2', {hasText: headline}).waitFor();
    await page.locator('#screen-plateWon canvas').waitFor();
    await page.locator(scenario === 'plateWon' ? '#takePlateHome' : '#leavePlate').click();
    await page.waitForFunction(() => T.navigator.current.screen !== 'plateWon');
    same(await page.evaluate(() => T.plateWaiting()), null, 'once');
    assert.ok(await page.evaluate(() => T.plateHolderId()), 'and the name is on the nameplate');
  }
  same(page.errors, []);
} finally {
  await browser.close();
}
console.log('Passed plate: who plays for it, its table, and its end after the crowning, once');
