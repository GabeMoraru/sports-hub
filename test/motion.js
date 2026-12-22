// Run with Playwright. Reduced motion moves nothing: every tap of every scene (the crawler of taps.js) starts only
// short fades (≤150 ms) and color changes, and a change of screen is a cross fade. With motion: a sheet flicked down
// by its grabber closes, a short drag springs back, and swipes turn between a screen's sections or go back, never to
// another tab, and never press what is under them.
import assert from 'node:assert/strict';
import open, {launch, newPhonePage, setAnimationSpeed, waitForStillness} from './support/app.js';
import {crawlEveryTap} from './support/crawl.js';
import {showScene} from './support/scenes.js';

const moving = [];
const taps = await crawlEveryTap({
  reducedMotion: 'reduce',
  check({scene, label, result}) {
    if (result.moving.length) moving.push(`${scene}: "${label}" moves: ${result.moving.slice(0, 4).join('; ')}`);
  },
});
assert.deepEqual(moving, [], 'with reduced motion these taps still move things');
console.log(`Passed motion (reduced): ${taps} kinds of control, fades only`);

const browser = await launch({webgl: false});
try {
  const page = await newPhonePage(browser);
  await open(page);
  await setAnimationSpeed(page, 1);
  const drag = async (from, to, steps = 8) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++)
      await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await page.mouse.up();
  };

  // a short drag of the grabber springs back; a long one closes the sheet
  await page.evaluate(showScene, 'settings');
  await waitForStillness(page);
  const grabber = await page.locator('.grabber').boundingBox();
  const grabberCenter = {x: grabber.x + grabber.width / 2, y: grabber.y + grabber.height / 2};
  await drag(grabberCenter, {x: grabberCenter.x, y: grabberCenter.y + 20}, 3);
  await waitForStillness(page);
  assert.equal(await page.evaluate(() => T.sheets.open.length), 1, 'a short drag springs back');
  await drag(grabberCenter, {x: grabberCenter.x, y: grabberCenter.y + 260});
  await page.waitForFunction(() => T.sheets.open.length === 0, null, {timeout: 3000});

  // a swipe from the left edge goes back
  await page.evaluate(showScene, 'slip');
  await waitForStillness(page);
  await drag({x: 4, y: 400}, {x: 220, y: 410});
  await page.waitForFunction(() => T.navigator.current.screen === 'home', null, {timeout: 3000});

  // a finger, not a mouse: the browser must not take the drag for a scroll of its own (touch-action), nor press what is under it
  const touches = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => touches.send('Input.dispatchTouchEvent', {type, touchPoints});
  const swipeFrom = async (from, distance) => {
    await waitForStillness(page);
    await touch('touchStart', from);
    for (let step = 1; step <= 10; step++)
      await touch('touchMove', {x: from.x + (step * distance) / 10, y: from.y + step / 2});
    await touch('touchEnd');
    await waitForStillness(page);
  };
  /** the middle of the first element matching `selector` that is on screen */
  const middleOf = (selector) =>
    page.evaluate((wanted) => {
      for (const one of document.querySelectorAll(wanted)) {
        const {left, top, width, height} = one.getBoundingClientRect();
        const [x, y] = [left + width / 2, top + height / 2];
        if (one.contains(document.elementFromPoint(x, y))) return {x, y};
      }
      throw new Error('nothing on screen matches ' + wanted);
    }, selector);
  const screen = () => page.evaluate(() => T.navigator.current.screen);
  const section = () => page.evaluate(() => document.querySelector('[data-screen] [role=tab][aria-selected=true]')?.id);
  const show = async (name) => {
    await page.evaluate(showScene, name);
    await page.locator('[data-screen] [role=tabpanel]').waitFor();
    await waitForStillness(page);
  };

  // the odds board: a swipe turns to the next league, from a price too, which it does not pick; past the ends it stays
  await show('odds');
  await page.evaluate(() => T.chooseBoardTab('featured'));
  await swipeFrom(await middleOf('#board .flap'), 200);
  assert.equal(await section(), 'board-featured', 'nothing left of the first');
  assert.equal(await page.locator('#board').evaluate((panel) => panel.style.transform), '', 'it springs back');
  await swipeFrom(await middleOf('#board .flap'), -200);
  assert.equal(await section(), 'board-nfl');
  assert.equal(await page.evaluate(() => T.slip.picks.length), 0, 'the price under the finger is not picked');
  await swipeFrom(await middleOf('#board-nba'), -200);
  assert.equal(await section(), 'board-nba', 'from the strip as well, which is not tapped');
  // scrolled down, the next one starts at its top
  await page.evaluate(() => T.chooseBoardTab('nfl'));
  await waitForStillness(page);
  await page.evaluate(() => (document.querySelector('#screen-odds .scroller').scrollTop = 400));
  await swipeFrom({x: 300, y: 600}, -200);
  assert.equal(await section(), 'board-nba');
  const gap = await page.evaluate(() => {
    const top = document.querySelector('#board').getBoundingClientRect().top;
    return top - document.querySelector('.pinnedHead').getBoundingClientRect().bottom;
  });
  assert.ok(Math.abs(gap) < 2, `the section starts under its strip (${gap} px off)`);
  await page.evaluate(() => T.chooseBoardTab('mlb'));
  await swipeFrom({x: 300, y: 600}, -200);
  assert.deepEqual([await screen(), await section()], ['odds', 'board-mlb'], 'never on to another tab of the app');
  // a tap still picks
  await page.evaluate(() => T.chooseBoardTab('nfl'));
  await waitForStillness(page);
  const price = await middleOf('#board .flap[aria-label^="Cowboys"]');
  await page.touchscreen.tap(price.x, price.y);
  assert.equal(await page.evaluate(() => T.slip.picks.length), 1);

  await show('bets');
  await swipeFrom({x: 300, y: 600}, -200);
  assert.equal(await section(), 'tickets-settled');
  assert.equal(await page.evaluate(() => T.sheets.open.length), 0, 'no ticket opens');
  await swipeFrom({x: 100, y: 600}, 200);
  assert.equal(await section(), 'tickets-open');
  await show('standings');
  await swipeFrom({x: 300, y: 600}, -200);
  assert.equal(await section(), 'table-season');

  // no sections: a swipe leads nowhere
  await page.evaluate(showScene, 'home');
  await swipeFrom({x: 300, y: 500}, -200);
  assert.equal(await screen(), 'home');

  // a game: back from above its strip and from the edge, its sections below; from the first of them, back again
  await show('gameProps');
  const strip = await middleOf('[data-screen] .pinnedHead');
  await swipeFrom({x: 300, y: strip.y + 112}, -200);
  assert.deepEqual([await screen(), await section()], ['game', 'gameBets-mine']);
  await swipeFrom({x: 100, y: strip.y + 112}, 200);
  assert.deepEqual([await screen(), await section()], ['game', 'gameBets-props']);
  await swipeFrom({x: 100, y: strip.y + 112}, 200);
  assert.equal(await screen(), 'odds', 'right of the first section: back');
  await show('gameProps');
  await swipeFrom({x: 300, y: strip.y + 112}, -200);
  await swipeFrom({x: 5, y: strip.y + 112}, 200);
  assert.equal(await screen(), 'odds', 'the left edge always goes back');
  await show('gameProps');
  await swipeFrom({x: 300, y: strip.y + 112}, -200);
  await swipeFrom({x: 100, y: strip.y - 60}, 200);
  assert.equal(await screen(), 'odds', 'and so does the part above the strip');

  assert.deepEqual(page.errors, []);
  console.log('Passed motion (gestures): sheet flick and spring back, swipes back and between sections');
} finally {
  await browser.close();
}
