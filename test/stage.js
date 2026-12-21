// Run with Playwright. Scenes on a Stage (kit/stage/Stage.svelte): the 3D bet slip starts and draws; its frames stop while
// the page is hidden and come back after; under reduced motion it draws only when asked (no endless loop); leaving its
// screen frees its WebGL context (no more live than canvases shown); and with no WebGL the stage shows its fallback.
// The scene is the bet slip's counter (src/ui/scenes/).
import assert from 'node:assert/strict';
import open, {launch, newPhonePage} from './support/app.js';
import {showScene} from './support/scenes.js';

// never just `canvas`: the lamps are canvases too
const SLIP_CANVAS = '[data-screen=slip] canvas.stage[data-ready]';
const framesOf = (page) => page.evaluate(() => document.querySelector('canvas.stage')?.framesDrawn ?? 0);
/** waits until more than `count` frames are drawn (a software-rendered scene can be slow on a busy machine) */
const framesPass = (page, count, what) =>
  page
    .waitForFunction((n) => (document.querySelector('canvas.stage')?.framesDrawn ?? 0) > n, count, {timeout: 5000})
    .catch(() => assert.fail(what));
// the counter sleeps once its chips lie still: the stake goes back and forth so there is always something to draw
const keepChipsMoving = (page) =>
  page.evaluate(() => void setInterval(() => T.setStake(T.slip.stake === 50 ? 200 : 50), 150));
const browser = await launch();
try {
  const page = await newPhonePage(browser);
  const warnings = [];
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()));
  await open(page);
  await page.evaluate(showScene, 'slip');
  await page.waitForSelector(SLIP_CANVAS);
  await page.waitForTimeout(600);
  const restingFrames = await framesOf(page);
  await page.waitForTimeout(400);
  assert.equal(await framesOf(page), restingFrames, 'no frames once the chips lie still');
  await keepChipsMoving(page);
  const startFrames = await framesOf(page);
  await framesPass(page, startFrames + 1, 'the scene animates');

  // hidden (another app in front): no frames
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {value: 'hidden', configurable: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(100);
  const hiddenFrames = await framesOf(page);
  await page.waitForTimeout(400);
  assert.equal(await framesOf(page), hiddenFrames, 'no frames while hidden');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {value: 'visible', configurable: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await framesPass(page, hiddenFrames, 'frames come back');
  // under an open sheet: no frames; closed: frames again
  await page.evaluate(() => void T.openSettings());
  await page.waitForTimeout(300);
  const coveredFrames = await framesOf(page);
  await page.waitForTimeout(400);
  assert.equal(await framesOf(page), coveredFrames, 'no frames under a sheet');
  await page.evaluate(() => T.closeTopSheet());
  await framesPass(page, coveredFrames, 'frames come back when the sheet closes');
  console.log('Passed stage: animates, sleeps while hidden or under a sheet');

  // in and out of the slip: each scene is disposed with its screen, its context freed. Counted from here on:
  // every WebGL context the page holds or makes, and how many were freed (lost). Patched only now: patched from the
  // first load (an init script), the frame checks above failed on a loaded machine, though not why
  await page.evaluate(() => {
    window.webglContexts = {created: 0, lost: 0};
    const count = (canvas) => {
      canvas.webglCounted = true;
      window.webglContexts.created++;
      canvas.addEventListener('webglcontextlost', () => window.webglContexts.lost++);
    };
    document.querySelectorAll('canvas.stage').forEach(count);
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      const context = getContext.call(this, kind, ...rest);
      if (/webgl/.test(kind) && context && !this.webglCounted) count(this);
      return context;
    };
  });
  for (let round = 0; round < 4; round++) {
    await page.evaluate(showScene, 'home');
    await page.locator('[data-screen=slip]').waitFor({state: 'detached'});
    await page.evaluate(showScene, 'slip');
    await page.waitForSelector(SLIP_CANVAS);
  }
  await page
    .waitForFunction(
      () =>
        window.webglContexts.created - window.webglContexts.lost <= document.querySelectorAll('canvas.stage').length,
      null,
      {timeout: 5000},
    )
    .catch(async () =>
      assert.fail(
        `WebGL contexts leak: ${JSON.stringify(await page.evaluate(() => window.webglContexts))} live past ` +
          'the canvases shown',
      ),
    );
  assert.ok((await page.evaluate(() => window.webglContexts.created)) >= 5, 'every round made a scene');
  assert.deepEqual(
    warnings.filter((text) => /context lost|too many active|CONTEXT_LOST/i.test(text)),
    [],
    'no lost or leaked WebGL contexts',
  );
  assert.deepEqual(page.errors, []);
  console.log('Passed stage: scenes dispose with their screens');

  // reduced motion: it draws, then sleeps until touched
  const still = await newPhonePage(browser, {reducedMotion: 'reduce'});
  await open(still);
  await still.evaluate(showScene, 'slip');
  await still.waitForSelector(SLIP_CANVAS);
  await still.waitForTimeout(300);
  const stillFrames = await framesOf(still);
  await still.waitForTimeout(400);
  assert.equal(await framesOf(still), stillFrames, 'reduced motion: no endless loop');
  const box = await still.locator('canvas.stage').boundingBox();
  await still.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await still.mouse.down();
  await still.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, {steps: 4});
  await still.mouse.up();
  await framesPass(still, stillFrames, 'reduced motion: a push still moves the chips');
  console.log('Passed stage: reduced motion draws on demand');

  // no WebGL: the fallback shows, no page error
  const noWebgl = await newPhonePage(browser);
  await noWebgl.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return /webgl/.test(kind) ? null : getContext.call(this, kind, ...rest);
    };
  });
  await open(noWebgl);
  await noWebgl.evaluate(showScene, 'slip');
  await noWebgl.waitForSelector('.stageFallback', {timeout: 5000});
  assert.deepEqual(noWebgl.errors, []);
  console.log('Passed stage: no WebGL shows the fallback');
} finally {
  await browser.close();
}
