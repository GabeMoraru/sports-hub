// Run with Playwright. Reduced motion moves nothing: every tap of every scene (the crawler of taps.js) starts only
// short fades (≤150 ms) and color changes, and a change of screen is a cross fade. With motion: a sheet flicked down
// by its grabber closes, a short drag springs back, and swipes in empty space go back a screen and
// between the tabs, never from a control.
import assert from 'node:assert/strict';
import open, {launch, newPhonePage, setAnimationSpeed, waitForStillness} from './support/app.js';
import {crawlEveryTap, firstShard, SHARD} from './support/crawl.js';
import {showScene} from './support/scenes.js';

const browser = await launch();
try {
  const moving = [];
  const taps = await crawlEveryTap(browser, {
    reducedMotion: 'reduce',
    check({scene, label, result}) {
      if (result.moving.length) moving.push(`${scene}: "${label}" moves: ${result.moving.slice(0, 4).join('; ')}`);
    },
  });
  assert.deepEqual(moving, [], 'with reduced motion these taps still move things');
  console.log(`Passed motion (reduced): ${taps} taps (shard ${SHARD.index}/${SHARD.count}), fades only`);

  // the gestures run once, on the first shard
  if (firstShard) {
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

    // in empty space a swipe slides to the tab beside this one; the first has none on its left
    const screenIs = (screen) =>
      page.waitForFunction(
        (name) => T.navigator.current.screen === name && !('navigation' in document.documentElement.dataset),
        screen,
        {timeout: 3000},
      );
    /** the middle of the first element matching `selector` (an odds row's team names are empty space) */
    const middleOf = async (selector) => {
      const box = await page.locator(selector).first().boundingBox();
      return {x: box.x + box.width / 2, y: box.y + box.height / 2};
    };
    const swipeFrom = async (from, distance) => {
      await waitForStillness(page);
      await drag(from, {x: from.x + distance, y: from.y + 5});
    };
    const title = () => middleOf('[data-screen] h1.title');
    await swipeFrom(await title(), 200);
    await waitForStillness(page);
    assert.equal(await page.evaluate(() => T.navigator.current.screen), 'home', 'nothing left of the first tab');
    assert.equal(
      await page.locator('#screen-home').evaluate((screen) => screen.style.transform),
      '',
      'it springs back',
    );
    await swipeFrom(await title(), -200);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.navigation), 'push', 'it slides');
    await screenIs('odds');
    await waitForStillness(page);
    await swipeFrom(await middleOf('#screen-odds .teams'), -90);
    await screenIs('bets');
    await waitForStillness(page);
    await swipeFrom(await title(), 200);
    await screenIs('odds');
    await waitForStillness(page);

    // a control keeps its drags; a pushed screen goes back from empty space too
    await swipeFrom(await middleOf('#screen-odds [role=tab]'), 200);
    await waitForStillness(page);
    assert.equal(await page.evaluate(() => T.navigator.current.screen), 'odds', 'a drag on a control stays');
    await page.evaluate(() => T.navigator.push({screen: 'bracket'}));
    await screenIs('bracket');
    await swipeFrom({x: 150, y: 85}, 200);
    await screenIs('odds');

    // a finger, not a mouse: the browser must not take the drag for a scroll of its own (touch-action)
    const touches = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => touches.send('Input.dispatchTouchEvent', {type, touchPoints});
    const from = await title();
    await touch('touchStart', from);
    for (let step = 1; step <= 10; step++) await touch('touchMove', {x: from.x + step * 20, y: from.y});
    await touch('touchEnd');
    await screenIs('home');

    assert.deepEqual(page.errors, []);
    console.log('Passed motion (gestures): sheet flick and spring back, swipes back and between tabs');
  }
} finally {
  await browser.close();
}
