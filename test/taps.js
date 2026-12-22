// Run with Playwright. No static interactions: every tap that changes what is on screen starts an animation, and
// everything it changes is covered by motion. The crawler (test/support/crawl.js) taps every control of every scene
// (test/support/scenes.js). A tap changed the screen when an element appeared or its box, text, transform, opacity or
// colors differ once the page settles (endless loops and canvases left out). It animated when a WAAPI animation, CSS
// animation or transition, Svelte transition or View Transition started; the press pulse every button gets aside. Each
// changed element must be in, around, or beside (only moved) something that animated. Reduced motion: motion.js.
import assert from 'node:assert/strict';
import {launch} from './support/app.js';
import {crawlEveryTap, SHARD} from './support/crawl.js';
import {SCENES} from './support/scenes.js';

// Taps that may change the screen without animating: [scene pattern, control pattern, reason]. Keep this tiny.
const EXEMPT = [];

const browser = await launch();
try {
  const failures = [];
  const taps = await crawlEveryTap(browser, {
    check({scene, label, result}) {
      if (EXEMPT.some(([scenePattern, control]) => scenePattern.test(scene) && control.test(label))) return;
      if (result.changed && !result.animations)
        failures.push(`${scene}: "${label}" changed the screen without animating`);
      else if (result.uncovered.length)
        failures.push(`${scene}: "${label}" changed things nothing animated: ${result.uncovered.join(', ')}`);
    },
  });
  assert.deepEqual(failures, [], failures.length + ' static interactions');
  console.log(`Passed taps: ${taps} taps over ${SCENES.length} scenes (shard ${SHARD.index}/${SHARD.count})`);
} finally {
  await browser.close();
}
