// Run with Playwright. The app fits every common iPhone (test/support/app.js IPHONES) in every
// scene (test/support/scenes.js): the screen is exactly one screen tall and never scrolls sideways; the root stays free
// to grow (the Home Screen's fix for WebKit bug 301108, kit/styles/kit.css); every control is on screen, unclipped and
// at least 44 px to tap; every field's text is 16px or more; and nothing tappable that stays put sits under the status
// bar's blur (--top-clear) or the home indicator (--bottom-clear). Content that scrolls may pass under both edges: that
// is what the frost and fade are for.
// The same at the largest text size the app follows (kit.css --pt), and no text runs off the side of the screen.
// In a desktop window (DESKTOP) the same holds inside the centered column, and nothing reaches outside it.
import assert from 'node:assert/strict';
import open, {DESKTOP, IPHONES, launch, newPhonePage, waitForStillness} from './support/app.js';
import {pageTools} from './support/crawl.js';
import {HOLD_STILL, SCENES, showScene, WEBGL_SCENES} from './support/scenes.js';

const STATUS_BAR_CLEARANCE_PX = 20;
const HOME_INDICATOR_MIN_CLEARANCE_PX = 12;
/** the iPhone's own text setting, as Safari hands it to the root: 135%, where the app stops growing */
const LARGE_TEXT_PX = 21.6;
const {seZoomed, se, pro} = IPHONES;
const largeText = Object.entries({seZoomed, se, pro}).map(([name, phone]) => [
  name + ' large text',
  {...phone, rootFontPx: LARGE_TEXT_PX},
]);

const problems = [];
const pageOf = async (browser, phone) => {
  const page = await newPhonePage(browser, {phone});
  await page.addInitScript(HOLD_STILL);
  await page.addInitScript(pageTools);
  await open(page);
  if (phone.rootFontPx) await page.addStyleTag({content: `html:root {font-size: ${phone.rootFontPx}px}`});
  return page;
};
const isDrawing = (page) =>
  page.evaluate(() =>
    Promise.race([
      new Promise((drawn) => requestAnimationFrame(() => drawn(true))),
      new Promise((gaveUp) => setTimeout(gaveUp, 5000, false)),
    ]),
  );
/** shows the scene and waits until every entrance has landed; false when it never comes to rest */
const comesToRest = async (page, scene) => {
  await page.evaluate(showScene, scene);
  if (!(await isDrawing(page))) return false;
  return waitForStillness(page).then(
    () => page.evaluate(() => window.__taps.settle()),
    () => false,
  );
};
/** every phone at once, each on a page of its own that goes from scene to scene */
const layOut = async (browser, phones, scenes) => {
  await Promise.all(
    phones.map(async ([phoneName, phone]) => {
      let page = await pageOf(browser, phone);
      for (const scene of scenes) {
        let isStill = await comesToRest(page, scene);
        // on a busy Linux runner Chromium now and then stops drawing a page for good: the scene gets one fresh page
        if (!isStill && !(await isDrawing(page))) {
          console.log(`${phoneName} ${scene}: the browser stopped drawing the page, opened again`);
          problems.push(...page.errors.map((error) => `${phoneName}: page error ${error}`));
          await page.context().close();
          page = await pageOf(browser, phone);
          isStill = await comesToRest(page, scene);
        }
        if (!isStill) {
          const moving = await page.evaluate(() => {
            const running = document.getAnimations().filter((one) => one.playState === 'running');
            return running.map(
              (one) =>
                `${one.animationName ?? one.transitionProperty ?? 'an animation'} on ${one.effect?.target?.className}`,
            );
          });
          problems.push(`${phoneName} ${scene}: never comes to rest: ${[...new Set(moving)].join(', ')}`);
        }
        const found = await page.evaluate(
          ({phone, statusBarClearance, homeIndicatorClearance}) => {
            const out = [];
            const width = innerWidth,
              height = innerHeight;
            const topClear = phone.safeTop + statusBarClearance,
              bottomClear = Math.max(phone.safeBottom, homeIndicatorClearance);
            if (document.documentElement.scrollWidth > width) out.push('the page scrolls sideways');
            if (document.documentElement.scrollHeight > height + 1) out.push('the page itself scrolls');
            for (const root of [document.documentElement, document.body])
              if (getComputedStyle(root).overflowY !== 'visible')
                out.push(root.tagName + ' clips: the Home Screen keeps a dead strip (WebKit bug 301108)');
            const screen = document.querySelector('[data-screen]')?.getBoundingClientRect();
            if (!screen || Math.abs(screen.height - height) > 1) out.push('the screen is not one screen tall');
            const sheetOpen = document.querySelector('[role=dialog]');
            // a desktop window: the app is a centered column, and everything tappable stays inside it
            const column = document.body.getBoundingClientRect();
            if (phone.desktop && (column.width > 480.5 || Math.abs(column.left - (width - column.right)) > 1))
              out.push(`the app is not a centered column (${Math.round(column.left)}–${Math.round(column.right)})`);
            // inside something that scrolls: it may pass under the edges
            const scrolls = (el) => {
              for (let node = el.parentElement; node; node = node.parentElement) {
                const style = getComputedStyle(node);
                if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return true;
              }
              return false;
            };
            for (const el of document.querySelectorAll('button, [role=button], input, textarea, a[href]')) {
              if (!el.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
              if (sheetOpen && !sheetOpen.contains(el)) continue;
              // a picture of a screen (the clinch's bracket, drawn smaller): nothing in it takes a tap
              if (el.closest('[inert]')) continue;
              const r = el.getBoundingClientRect();
              const name =
                (el.id ? '#' + el.id : el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24)) ||
                el.tagName;
              const scrolling = scrolls(el);
              if (r.left < -0.5 || r.right > width + 0.5) out.push(`${name} is off screen sideways`);
              if (phone.desktop && (r.left < column.left - 0.5 || r.right > column.right + 0.5))
                out.push(`${name} is outside the app's column`);
              if (!scrolling && (r.top < -0.5 || r.bottom > height + 0.5)) {
                // what placed it there: the sheet, the keyboard inset the kit measured, the visual viewport, the scroll
                const sheet = el.closest('[role=dialog]')?.getBoundingClientRect();
                const keyboard =
                  getComputedStyle(document.documentElement).getPropertyValue('--keyboard-inset') || 'unset';
                out.push(
                  `${name} is off screen (${Math.round(r.top)}–${Math.round(r.bottom)}; sheet ${sheet ? `${Math.round(sheet.top)}–${Math.round(sheet.bottom)}` : 'none'}, keyboard inset ${keyboard}, visual viewport ${Math.round(visualViewport.height)} at ${Math.round(visualViewport.offsetTop)}, scrollY ${scrollY})`,
                );
              }
              if (Math.min(r.width, r.height) < 43.5)
                out.push(`${name} is too small to tap (${Math.round(r.width)}×${Math.round(r.height)})`);
              if (el.scrollWidth > el.clientWidth + 1 && el.tagName === 'BUTTON')
                out.push(`${name}'s label is clipped`);
              if (!scrolling && r.top < topClear - 0.5)
                out.push(`${name} is under the status bar (top ${Math.round(r.top)})`);
              if (!scrolling && r.bottom > height - bottomClear + 0.5)
                out.push(`${name} is on the home indicator (bottom ${Math.round(r.bottom)} of ${height})`);
            }
            const texts = document.createTreeWalker(sheetOpen ?? document.body, NodeFilter.SHOW_TEXT);
            while (texts.nextNode()) {
              const text = texts.currentNode;
              if (
                !text.data.trim() ||
                !text.parentElement.checkVisibility({visibilityProperty: true, opacityProperty: true})
              )
                continue;
              const range = document.createRange();
              range.selectNodeContents(text);
              const r = range.getBoundingClientRect();
              // something of its own that clips or scrolls sideways may hold more than fits; the screen's scroller may not
              const isCut = (node) => {
                if (!node || node.matches('[data-screen], [role=dialog], body')) return false;
                const {overflowX, overflowY} = getComputedStyle(node);
                return (overflowX !== 'visible' && !/(auto|scroll)/.test(overflowY)) || isCut(node.parentElement);
              };
              if (r.width > 1 && (r.left < -0.5 || r.right > width + 0.5) && !isCut(text.parentElement))
                out.push(`"${text.data.trim().slice(0, 24)}" runs off the side`);
            }
            // iOS zooms into a field under 16px and a Home Screen app stays zoomed: a component's own `font:` can undo
            // kit.css's floor (an invisible select over a custom control still takes focus, so opacity doesn't excuse it)
            for (const field of document.querySelectorAll('input, textarea, select')) {
              const size = parseFloat(getComputedStyle(field).fontSize);
              if (field.checkVisibility() && size < 16)
                out.push(`${field.id ? '#' + field.id : field.tagName} field text is ${size}px (iOS zooms under 16px)`);
            }
            return out;
          },
          {phone, statusBarClearance: STATUS_BAR_CLEARANCE_PX, homeIndicatorClearance: HOME_INDICATOR_MIN_CLEARANCE_PX},
        );
        for (const problem of found) problems.push(`${phoneName} ${phone.width}×${phone.height} ${scene}: ${problem}`);
      }
      if (phone.desktop && scenes === SCENES) {
        // a keyboard: Escape closes the top sheet first, and goes back once none is open
        await page.evaluate(showScene, 'slip');
        // focus moves into the sheet, the page behind it can't take any, and closing gives it back
        const focusIsOn = (selector) => page.evaluate((s) => !!document.activeElement?.closest(s), selector);
        const opener = page.locator('[data-screen] button').first();
        await opener.evaluate((button) => button.setAttribute('data-opener', ''));
        await opener.focus();
        await page.evaluate(() => void T.openSettings());
        await page.locator('[role=dialog]').waitFor();
        if (!(await focusIsOn('[role=dialog]'))) problems.push('desktop: an open sheet does not take the focus');
        if (!(await page.evaluate(() => !!document.querySelector('[data-screen]').closest('[inert]'))))
          problems.push('desktop: the page behind an open sheet still takes focus');
        await page.keyboard.press('Escape');
        await page.locator('[role=dialog]').waitFor({state: 'detached'});
        if (!(await focusIsOn('[data-opener]'))) problems.push('desktop: a closed sheet does not give the focus back');
        if ((await page.evaluate(() => T.navigator.current.screen)) !== 'slip')
          problems.push('desktop: Escape with a sheet open went back instead of closing the sheet');
        await page.keyboard.press('Escape');
        await page
          // the screen change waits for frames, slow with 3D drawn in software on a busy CI runner
          .waitForFunction(() => T.navigator.current.screen === 'home', null, {timeout: 15000})
          .catch(() => problems.push('desktop: Escape does not go back'));
      }
      problems.push(...page.errors.map((error) => `${phoneName}: page error ${error}`));
      await page.context().close();
    }),
  );
};

const phones = [...Object.entries({...IPHONES, desktop: DESKTOP}), ...largeText];
const flat = await launch({webgl: false});
const withWebgl = await launch();
try {
  await layOut(flat, phones, SCENES);
  // software 3D is slow: the narrowest phone with the largest text, the usual one and a desktop window
  const few = ['seZoomed large text', 'pro', 'desktop'];
  // one after another, as the crawler does (test/support/crawl.js)
  for (const phone of phones.filter(([name]) => few.includes(name))) await layOut(withWebgl, [phone], WEBGL_SCENES);
  assert.deepEqual(problems, [], problems.length + ' layout problems');
  console.log(
    `Passed mobile: ${SCENES.length} scenes fit ${Object.keys(IPHONES).join(', ')}, a desktop window and large text`,
  );
} finally {
  await Promise.all([flat.close(), withWebgl.close()]);
}
