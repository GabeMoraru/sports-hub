// Run with Playwright. The Add to Home Screen guide (kit/ui/HomeScreenGuide.svelte): a first visit in iPhone Safari
// opens it by itself, once ever (a reload doesn't); Settings opens it again. It fits the smallest iPhone without
// scrolling, acts out every tap (the touch dot lands on what each scene taps), and pauses. Opened from the Home Screen,
// or in a desktop browser, it never offers itself, but Settings still plays it again on request. A lazy sheet that
// fails to load says so.
import assert from 'node:assert/strict';
import open, {IPHONES, launch, newPhonePage} from './support/app.js';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
// main.ts waits 1200 ms before offering the guide, then the sheet rises
const OFFER_WAIT_MS = 2000;
const GUIDE = '[data-sheet="Add to Home Screen"]';

const browser = await launch({webgl: false});
try {
  await Promise.all(
    [
      {phone: IPHONES.se, userAgent: IPHONE_SAFARI},
      {phone: IPHONES.pro, userAgent: IPHONE_SAFARI},
      {phone: IPHONES.proMax, userAgent: IPHONE_SAFARI},
      {phone: IPHONES.pro, userAgent: IPHONE_SAFARI, homeScreenApp: true},
      {phone: IPHONES.pro},
    ].map(async ({phone, userAgent, homeScreenApp}) => {
      const where = `${phone.width}×${phone.height}${userAgent ? ' Safari' : ' desktop'}${homeScreenApp ? ' Home Screen app' : ''}`;
      const page = await newPhonePage(browser, {phone, userAgent});
      if (homeScreenApp) await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
      const guide = page.locator(GUIDE);
      const clip = page.locator(`${GUIDE} [data-step]`);
      await open(page, {settleMs: OFFER_WAIT_MS});
      // my rival's draw plays first; the sample's own results would come in meanwhile
      await page.evaluate(() => T.markRivalShowWatched('draw'));

      if (!userAgent || homeScreenApp) {
        assert.equal(await guide.count(), 0, `no guide (${where})`);
        await page.locator('#tab-profile').tap();
        await page.locator('#openSettings').tap();
        await page.locator('[data-sheet="Settings"]').waitFor();
        const replay = page.locator('#openHomeScreenGuide');
        assert.equal((await replay.innerText()).trim(), 'Home Screen guide', `Settings offers it again (${where})`);
        await replay.tap();
        await clip.waitFor({timeout: 10000}).catch(() => assert.fail(`Settings plays the guide again (${where})`));
        assert.deepEqual(page.errors, []);
        return;
      }

      await clip.waitFor({timeout: 10000}).catch(() => assert.fail(`a first visit opens the guide (${where})`));
      const overflow = await page.evaluate((selector) => {
        const body = document.querySelector(selector + ' .body');
        return body.scrollHeight - body.clientHeight;
      }, GUIDE);
      assert.equal(overflow, 0, `the guide fits without scrolling (${where})`);

      // every scene plays: the dot presses what each tap names only once it is on it, and hides once the app is open
      const sceneCount = await page.evaluate(() => {
        // real time: each scene holds long enough for its dot to land even on a loaded CI runner
        T.pace.scale = 1;
        return document.querySelectorAll('[data-sheet="Add to Home Screen"] .progress span').length;
      });
      assert.equal(sceneCount, 7, 'seven scenes: five taps in Safari, the icon, the app open');
      await page.locator('#homeScreenGuidePlay').tap(); // pause, then play: the clock restarts at the new pace
      await page.locator('#homeScreenGuidePlay').tap();
      // from wherever the clip is now (it has been playing since it opened), once around
      const firstStep = Number(await page.locator(GUIDE + ' [data-step]').getAttribute('data-step'));
      for (let offset = 0; offset < sceneCount; offset++) {
        const scene = (firstStep + offset) % sceneCount;
        await page
          .waitForFunction(
            ({scene, selector}) => {
              const screen = document.querySelector(selector + ' [data-step]'),
                touch = screen.querySelector('.touch'),
                target = screen.querySelector(`[data-target="${scene}"]`);
              if (screen.dataset.step !== String(scene)) return false;
              if (!target) return !touch.classList.contains('shown');
              const a = target.getBoundingClientRect(),
                b = touch.getBoundingClientRect();
              const x = b.left + b.width / 2,
                y = b.top + b.height / 2;
              const onTarget = x > a.left && x < a.right && y > a.top && y < a.bottom;
              // a press anywhere else is the bug this guards: wait for the press, then it must be on target
              if (!touch.classList.contains('pressing')) return false;
              if (!onTarget) throw new Error(`scene ${scene}: the dot pressed off its target`);
              return true;
            },
            {scene, selector: GUIDE},
            {timeout: 10000},
          )
          .catch(() => assert.fail(`the dot presses scene ${scene}'s tap, or hides once the app is open (${where})`));
      }

      // Pause holds the clip
      await page.locator('#homeScreenGuidePlay').tap();
      const held = await clip.getAttribute('data-step');
      await page.waitForTimeout(1500);
      assert.equal(await clip.getAttribute('data-step'), held, 'a paused clip holds its scene');
      assert.equal((await page.locator('#homeScreenGuidePlay').innerText()).trim(), 'Play');

      await page.locator('#homeScreenGuideDone').tap();
      await guide.waitFor({state: 'detached', timeout: 3000}).catch(() => assert.fail('Got it closes the guide'));

      // once ever: a reload doesn't bring it back
      await page.reload();
      await page.waitForFunction(() => window.T);
      await page.waitForTimeout(OFFER_WAIT_MS);
      assert.equal(await guide.count(), 0, `the guide offers itself once (${where})`);

      // Settings opens it again
      await page.locator('#tab-profile').tap();
      await page.locator('#openSettings').tap();
      await page.locator('#openHomeScreenGuide').tap();
      await clip.waitFor({timeout: 10000}).catch(() => assert.fail('Settings opens the guide'));
      assert.deepEqual(page.errors, []);
    }),
  );
  console.log('Passed Add to Home Screen guide: offered once in Safari, fits, acts out every tap, pauses');

  // a lazy sheet whose code can't arrive (offline before it was ever cached) opens and says so (kit/ui/SheetHost)
  const offline = await newPhonePage(browser);
  await open(offline);
  await offline.route(/HomeScreenGuideSheet.*\.js$/, (route) => route.abort());
  await offline.evaluate(() => void T.openHomeScreenGuide());
  await offline
    .locator(GUIDE + ' .loadFailure')
    .waitFor({timeout: 5000})
    .catch(() => assert.fail('a sheet that fails to load says so in the sheet'));
  console.log('Passed a sheet that fails to load says so');
} finally {
  await browser.close();
}
