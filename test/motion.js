// Run with Playwright. Reduced motion moves nothing: every tap of every scene (the crawler of taps.js) starts only
// short fades (≤150 ms) and color changes, and a change of screen is a cross fade. With motion: a sheet flicked down
// by its grabber closes, a short drag springs back, and a swipe from the left edge goes back a screen.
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
    await page.evaluate(showScene, 'playground');
    await waitForStillness(page);
    await drag({x: 4, y: 400}, {x: 220, y: 410});
    await page.waitForFunction(() => T.navigator.current.screen === 'home', null, {timeout: 3000});

    assert.deepEqual(page.errors, []);
    console.log('Passed motion (gestures): sheet flick and spring back, edge swipe back');
  }
} finally {
  await browser.close();
}
