// Run with Playwright. Scenes on a Stage (kit/stage/Stage.svelte): the 3D bet slip starts and draws; its frames stop while
// the page is hidden and come back after; under reduced motion it draws only when asked (no endless loop); leaving its
// screen frees its WebGL context (no more live than canvases shown); a GPU lost and given back finds every scene drawn
// again, and the trophy case takes little of it; and with no WebGL the stage shows its fallback.
// The scene is the bet slip's counter (src/ui/scenes/).
import assert from 'node:assert/strict';
import open, {launch, newPhonePage, waitForStillness} from './support/app.js';
import {HOLD_STILL, showScene} from './support/scenes.js';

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
const blank = [];
/** runs in the page before the app: adds up what the live textures of every canvas take, mipmaps included */
function countTextureBytes() {
  const sizes = new Map();
  const bound = new WeakMap();
  const patch = (name, after) => {
    const original = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...args) {
      after(this, args);
      return original.apply(this, args);
    };
  };
  patch('bindTexture', (gl, [target, texture]) => target === gl.TEXTURE_2D && bound.set(gl, texture));
  patch('texStorage2D', (gl, [target, levels, , width, height]) => {
    if (target === gl.TEXTURE_2D) sizes.set(bound.get(gl), {gl, bytes: width * height * 4 * (levels > 1 ? 4 / 3 : 1)});
  });
  patch('deleteTexture', (gl, [texture]) => sizes.delete(texture));
  window.textureBytes = () => {
    const shown = document.querySelector('[data-screen] canvas.stage').getContext('webgl2');
    return [...sizes.values()].reduce((sum, {gl, bytes}) => sum + (gl === shown ? bytes : 0), 0);
  };
}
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
  await page.evaluate(() => T.sheets.open.at(-1).close());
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
  // its chips never lie still: left open, it takes the software GPU from every page below
  await page.context().close();
  console.log('Passed stage: scenes dispose with their screens');

  // reduced motion: it draws, then sleeps until touched
  const still = await newPhonePage(browser, {reducedMotion: 'reduce'});
  await open(still);
  await still.evaluate(showScene, 'slip');
  await still.waitForSelector(SLIP_CANVAS);
  // a slow runner draws its last frame late: it must stop within 5 seconds, and an endless loop never does
  let stillFrames;
  const giveUpAt = Date.now() + 5000;
  do {
    assert.ok(Date.now() < giveUpAt, 'reduced motion: no endless loop');
    stillFrames = await framesOf(still);
    await still.waitForTimeout(400);
  } while (stillFrames === 0 || (await framesOf(still)) !== stillFrames);
  const box = await still.locator('canvas.stage').boundingBox();
  await still.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await still.mouse.down();
  await still.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, {steps: 4});
  await still.mouse.up();
  await framesPass(still, stillFrames, 'reduced motion: a push still moves the chips');
  await still.context().close();
  console.log('Passed stage: reduced motion draws on demand');

  // the GPU's memory taken back while the app was away (iOS does this), then returned: every scene is drawn again as it was,
  // also one that had come to rest. Two pictures of one still scene differ by nothing but noise
  const lost = await newPhonePage(browser);
  await lost.addInitScript(HOLD_STILL);
  await lost.addInitScript(countTextureBytes);
  await open(lost);
  const looksOf = async (canvas) => {
    const picture = (await canvas.screenshot()).toString('base64');
    return lost.evaluate(async (source) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + source)).blob());
      const small = new OffscreenCanvas(48, 48).getContext('2d');
      small.drawImage(image, 0, 0, 48, 48);
      return [...small.getImageData(0, 0, 48, 48).data];
    }, picture);
  };
  const difference = (one, other) => one.reduce((sum, value, at) => sum + Math.abs(value - other[at]), 0) / one.length;
  for (const scene of ['slip', 'allIn', 'profile', 'crowningMine', 'gameFinal']) {
    // the memory is an iPhone's: two pixels to a point, not this suite's one
    await lost.evaluate(
      (ratio) => {
        Object.defineProperty(window, 'devicePixelRatio', {value: ratio, configurable: true});
      },
      scene === 'profile' ? 2 : 1,
    );
    await lost.evaluate(showScene, scene);
    const canvas = lost.locator('[data-screen] canvas.stage[data-ready]').first();
    await canvas.waitFor();
    await waitForStillness(lost);
    await canvas.scrollIntoViewIfNeeded();
    // until it rests: nothing drawn in two looks running, each of 700 ms and ten of the page's frames (an animating scene
    // draws in every one, but a busy GPU can leave seconds between them: a picture taken there is of chips in the air)
    const giveUpRestAt = Date.now() + 60000;
    for (let drawn = 0, equalLooks = 0; equalLooks < 2;) {
      assert.ok(Date.now() < giveUpRestAt, `${scene} comes to rest`);
      await lost.waitForTimeout(700);
      await lost.evaluate(async () => {
        for (let frame = 0; frame < 10; frame++) await new Promise(requestAnimationFrame);
      });
      const drawnNow = await framesOf(lost);
      equalLooks = drawnNow && drawnNow === drawn ? equalLooks + 1 : 0;
      drawn = drawnNow;
    }
    const before = await looksOf(canvas);
    if (scene === 'profile') {
      const megabytes = (await lost.evaluate(() => window.textureBytes())) / 1e6;
      console.log(`The trophy case holds ${megabytes.toFixed(1)} MB of textures`);
      assert.ok(megabytes < 8, `the trophy case holds ${megabytes.toFixed(1)} MB of textures`);
    }
    await canvas.evaluate(async (element) => {
      const extension = element.getContext('webgl2').getExtension('WEBGL_lose_context');
      const heard = (type) => new Promise((resolve) => element.addEventListener(type, resolve, {once: true}));
      const isLost = heard('webglcontextlost');
      extension.loseContext();
      await isLost;
      // the browser refuses to restore a context while its loss is still being told
      await new Promise((resolve) => setTimeout(resolve, 50));
      const isBack = heard('webglcontextrestored');
      extension.restoreContext();
      await isBack;
    });
    // software rendering takes its time on a busy machine; a scene that isn't drawn again never gets there
    const giveUpAt = Date.now() + 10000;
    let change;
    do {
      await lost.waitForTimeout(300);
      change = difference(before, await looksOf(canvas));
    } while (change > 2 && Date.now() < giveUpAt);
    if (change > 2) blank.push(`${scene} (${change.toFixed(1)})`);
  }
  assert.deepEqual(blank, [], 'drawn again after the GPU came back');
  assert.deepEqual(lost.errors, []);
  await lost.context().close();
  console.log('Passed stage: scenes come back with the GPU, the trophy case stays small');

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
