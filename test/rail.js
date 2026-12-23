// The rail and the swing in the page, over the stand-in for Firebase: I am at a game's rail only while its screen is in
// front, never for a bet I hold; what others throw flies once and is said once; and a score that carries my bet across its line
// is marked once, from live news only.
// Run: node test/rail.js
/* global standIn -- the stand-in in the page (test/support/store.js) */
import assert from 'node:assert/strict';
import {launch, newPhonePage, appUrl} from './support/app.js';
import fakeData, {smallHub} from './support/store.js';

const browser = await launch({webgl: false});
const now = Date.now();
const seed = smallHub(now);
const game = {...seed.docs['games/401'], state: 'live', startsAt: now - 3_600_000, clockLabel: 'Q3 4:12'};
const at = (awayScore, homeScore) => ({...game, awayScore, homeScore});
seed.docs['games/401'] = at(20, 17);
seed.docs['boards/nfl'].games = [at(20, 17)];
seed.docs['bets/b1'] = {
  memberId: 'u1',
  weekId: 's-w1',
  legs: [
    {
      gameId: '401',
      league: 'nfl',
      marketId: '401:spread',
      marketKind: 'spread',
      phase: 'pregame',
      side: 'home',
      line: -2.5,
      price: -110,
      prop: null,
      label: 'Chiefs -2.5',
      gameLabel: 'BUF @ KC',
      gameStartsAt: game.startsAt,
      result: 'open',
    },
  ],
  stake: 100,
  payout: 190,
  boostPercent: 0,
  status: 'open',
  placedAt: now - 7_200_000,
};
seed.values = {'live/401': {gameId: '401', game: at(20, 17), markets: [], checkedAt: now}};

try {
  const page = await newPhonePage(browser);
  await page.addInitScript(() => {
    window.felt = 0;
    navigator.vibrate = () => !!++window.felt;
  });
  await page.addInitScript(fakeData, seed);
  await page.goto(await appUrl());
  await page.waitForFunction(() => window.T?.hub?.myBets?.length && T.hub.liveMarkets['401']);
  await page.evaluate(() => T.loadEverythingLater());
  const presentAtRail = () => page.evaluate(() => [...standIn.present].filter((path) => path.startsWith('rail/')));
  const flap = page.locator('.plate .face:not([aria-hidden])').first();
  const saysOnFlap = (words) =>
    page.waitForFunction(
      (said) => document.querySelector('.plate .face:not([aria-hidden])')?.textContent.trim() === said,
      words,
    );
  /** the live copy as the poller writes it, read `age` ms ago */
  const sayScore = (awayScore, homeScore, age = 0) =>
    page.evaluate(
      ([one, readAgo]) =>
        standIn.setValue('live/401', {gameId: '401', game: one, markets: [], checkedAt: Date.now() - readAgo}),
      [at(awayScore, homeScore), age],
    );
  const felt = () => page.evaluate(() => window.felt);

  // ---- the swing, on Home
  await flap.waitFor();
  await saysOnFlap('Short by 5.5');
  assert.deepEqual(await presentAtRail(), [], 'a bet on the game puts nobody at its rail');
  await sayScore(20, 24);
  await saysOnFlap('Covering by 1.5');
  assert.equal(await felt(), 1, 'across: felt once');
  await sayScore(20, 17);
  await saysOnFlap('Short by 5.5');
  await sayScore(20, 24);
  await saysOnFlap('Covering by 1.5');
  assert.equal(await felt(), 1, 'a score taken back and given again is not another');

  // the prices stop coming, and what comes after is old news
  await page.evaluate(() => T.navigator.resetTo({screen: 'home'}, {screen: 'bets'}));
  await sayScore(27, 24);
  await saysOnFlap('5.5 short of covering');
  await sayScore(27, 24, 80_000);
  await page.waitForFunction(() => T.hub.quietLive['401']);
  await sayScore(27, 31);
  await saysOnFlap('Covering by 1.5');
  assert.equal(await felt(), 1, 'what happened during a gap is not marked');

  // ---- the rail
  await page.evaluate(() => T.navigator.push({screen: 'game', gameId: '401'}));
  const rail = page.locator('.rail');
  await rail.waitFor();
  await page.waitForFunction(() => standIn.present.has('rail/401/u1'));
  await rail.getByText('You have the rail to yourself').waitFor();
  assert.equal(await rail.getByRole('button').count(), 0, 'nobody to throw to');
  const sayRail = (entries) =>
    page.evaluate((given) => {
      const time = Date.now();
      standIn.setValue(
        'rail/401',
        Object.fromEntries(given.map(([id, reaction]) => [id, {at: time, ...(reaction && {reaction})}])),
      );
    }, entries);
  await sayRail([['u1'], ['u2'], ['gone']]);
  await rail.getByText('Rival').waitFor();
  assert.doesNotMatch(await rail.innerText(), /Tester|Someone|more/, 'neither me nor someone who is no member');

  const throwFire = rail.getByRole('button', {name: 'Throw Fire'});
  await throwFire.click();
  await rail.getByRole('button', {name: 'Throw Laugh'}).click({force: true});
  assert.deepEqual(
    await page.evaluate(() => standIn.written.map(({path, value}) => [path, value.reaction])),
    [['rail/401/u1', 'fire']],
    'one at a time',
  );

  // others': into the canvas, and one sentence for all of them
  await page.evaluate(() => (T.pace.scale = 0.02));
  await page.waitForFunction(() => document.querySelector('.rail canvas')?.dataset.ready);
  const frames = () => page.evaluate(() => document.querySelector('.rail canvas').framesDrawn ?? 0);
  // off screen, where the taps above may have scrolled it to, a stage draws nothing
  await page.evaluate(() => document.querySelector('.rail canvas').scrollIntoView({block: 'center'}));
  const framesBefore = await frames();
  await sayRail([['u1'], ['u2', 'skull']]);
  await page.waitForFunction((before) => document.querySelector('.rail canvas').framesDrawn > before + 3, framesBefore);
  await rail.getByRole('status').getByText('Rival threw Skull').waitFor({state: 'attached'});

  await page.evaluate(() => (standIn.refusesValues = true));
  await page.waitForFunction(() => document.querySelector('.slips [aria-disabled="false"]'));
  await throwFire.click();
  await rail.getByRole('alert').waitFor();

  // out of sight, and gone
  const setHidden = (isHidden) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', {value: hidden, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
    }, isHidden);
  await setHidden(true);
  assert.deepEqual(await presentAtRail(), [], 'a page out of sight is nobody at the rail');
  await setHidden(false);
  await page.waitForFunction(() => standIn.present.has('rail/401/u1'));
  await page.evaluate(() => T.navigator.pop());
  await page.waitForFunction(() => !standIn.present.has('rail/401/u1'));
  assert.deepEqual(page.errors, []);
  console.log('Passed the rail and the swing');
} finally {
  await browser.close();
}
