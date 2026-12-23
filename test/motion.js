// Run with Playwright. Reduced motion moves nothing: every tap of every scene (the crawler of taps.js) starts only
// short fades (≤150 ms) and color changes, and a change of screen is a cross fade. What a finger drags: gestures.js.
import assert from 'node:assert/strict';
import {crawlEveryTap} from './support/crawl.js';

const moving = [];
const taps = await crawlEveryTap({
  reducedMotion: 'reduce',
  check({scene, label, result}) {
    if (result.moving.length) moving.push(`${scene}: "${label}" moves: ${result.moving.slice(0, 4).join('; ')}`);
  },
});
assert.deepEqual(moving, [], 'with reduced motion these taps still move things');
console.log(`Passed motion (reduced): ${taps} kinds of control, fades only`);
