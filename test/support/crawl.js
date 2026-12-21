// The tap crawler shared by taps.js (every change animates) and motion.js (reduced motion moves nothing).
// From each scene (test/support/scenes.js) it taps every visible control a finger can reach, once (a click event from
// page JS, so a button's own :active press never counts), on a fresh copy of the scene each time, and reports what
// changed and what animated. TAPS_VERBOSE=1 prints every tap.
import assert from 'node:assert/strict';
import {availableParallelism} from 'node:os';
import open, {newPhonePage} from './app.js';
import {SCENES, showScene} from './scenes.js';

// pages crawling at once: CRAWL_PAGES (CI gives each crawler a runner of its own), else half the cores (other test
// files run beside this one)
const WORKERS = process.env.CRAWL_PAGES
  ? Number(process.env.CRAWL_PAGES)
  : Math.max(2, Math.min(6, Math.floor(availableParallelism() / 2)));
if (!(Number.isInteger(WORKERS) && WORKERS > 0)) throw new Error('CRAWL_PAGES must be a positive whole number');

/** CRAWL_SHARD=k/n: this run taps every nth control, starting at the kth (CI splits each crawler over n runners) */
export const SHARD = (() => {
  const value = process.env.CRAWL_SHARD;
  if (!value) return {index: 1, count: 1};
  const [, index, count] = value.match(/^(\d+)\/(\d+)$/) ?? [];
  if (!index || Number(index) < 1 || Number(index) > Number(count))
    throw new Error('CRAWL_SHARD must look like 2/3, got ' + value);
  return {index: Number(index), count: Number(count)};
})();
/** this run is the first (or only) shard: work done once per crawler goes here */
export const firstShard = SHARD.index === 1;
const verbose = !!process.env.TAPS_VERBOSE;

/** In the page, before the app: records every animation that starts and tells when the page is quiet. */
export function pageTools() {
  let recording = false,
    log = [],
    lastMutation = performance.now(),
    framesSinceMutation = 0;
  // frames, not only time: a slow frame (software 3D on a loaded runner) can hold back the entrance of what was just
  // added, and the page would look quiet for a while before its new rows even start to appear
  const countFrames = () => {
    framesSinceMutation++;
    requestAnimationFrame(countFrames);
  };
  requestAnimationFrame(countFrames);
  // the parent too: an element animating out leaves it, and what it leaves behind closes up
  const note = (kind, target, detail) =>
    recording && target && log.push({kind, target, parent: target.parentElement, detail});
  // what an animation moves: any property but opacity and colors (reduced motion allows only those)
  const MOVEMENT = /transform|translate|scale|rotate|^(top|left|right|bottom|width|height|inset)$|margin|clip|filter/i;
  const movesIn = (keyframes) =>
    keyframes
      .flatMap((k) => Object.keys(k))
      .filter((key) => MOVEMENT.test(key) && !/^(offset|easing|composite)$/.test(key));
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    const animation = nativeAnimate.call(this, frames, options);
    const keyframes = Array.isArray(frames) ? frames : [];
    note('waapi', this, {
      frames: keyframes,
      moves: movesIn(keyframes),
      duration: Number(animation.effect.getTiming().duration) || 0,
    });
    return animation;
  };
  const nativeViewTransition = Document.prototype.startViewTransition;
  if (nativeViewTransition)
    Document.prototype.startViewTransition = function (...args) {
      const transition = nativeViewTransition.apply(this, args);
      // kit/motion.ts sets data-navigation before starting: 'fade' is the reduced-motion cross fade
      note('view-transition', document.documentElement, {navigation: document.documentElement.dataset.navigation});
      return transition;
    };
  document.addEventListener(
    'animationstart',
    (e) => {
      const animation = e.target.getAnimations?.().find((a) => a.animationName === e.animationName);
      const keyframes = animation?.effect.getKeyframes() ?? [];
      note('css-animation', e.target, {
        name: e.animationName,
        moves: movesIn(keyframes),
        duration: Number(animation?.effect.getTiming().duration) || 0,
      });
    },
    true,
  );
  document.addEventListener(
    'transitionrun',
    (e) =>
      note('css-transition', e.target, {
        property: e.propertyName,
        moves: movesIn([{[e.propertyName]: 1}]),
        duration: parseFloat(getComputedStyle(e.target).transitionDuration) * 1000 || 0,
      }),
    true,
  );
  addEventListener('DOMContentLoaded', () =>
    new MutationObserver(() => {
      lastMutation = performance.now();
      framesSinceMutation = 0;
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    }),
  );

  const visible = (el) => {
    if (!el.isConnected || !el.checkVisibility?.({visibilityProperty: true, opacityProperty: true})) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  // a finger can reach it: what is drawn at its center, or a quarter of the way in (a card tucked under the next one
  // in a fan), is it
  const onTop = (el) => {
    const r = el.getBoundingClientRect();
    return [0.5, 0.25].some((fractionAcross) => {
      const hit = document.elementFromPoint(r.left + r.width * fractionAcross, r.top + r.height / 2);
      return hit && (hit === el || el.contains(hit));
    });
  };
  const endless = (el) => el.getAnimations().some((a) => a.effect?.getComputedTiming().iterations === Infinity);
  const ownText = (el) =>
    [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .filter(Boolean)
      .join(' ');
  const signature = (el) => {
    const r = el.getBoundingClientRect(),
      cs = getComputedStyle(el);
    return {
      box: [r.x, r.y, r.width, r.height].map(Math.round).join(','),
      look: [ownText(el), cs.transform, cs.opacity, cs.color, cs.backgroundColor, cs.fill].join('|'),
    };
  };
  // a canvas draws every frame without changing the DOM: never a "change" to cover
  const isCanvas = (el) => el.tagName === 'CANVAS';
  const quietFor = (ms) =>
    performance.now() - lastMutation > ms &&
    framesSinceMutation >= 3 &&
    !document
      .getAnimations()
      .some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);

  window.__taps = {
    async settle(timeoutMs = 15000) {
      const start = performance.now();
      // quiet across a rendered frame: an animation that just finished sends its finish event (where a Svelte
      // transition lets go of its last frame) only with the next frame, which a slow software-rendered frame delays
      const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      while (performance.now() - start < timeoutMs) {
        if (quietFor(160)) {
          await nextFrame();
          if (quietFor(160)) return true;
        }
        await new Promise((r) => setTimeout(r, 40));
      }
      return false;
    },
    controls() {
      // an aria-disabled control still takes a tap (a native disabled button never does): whatever it changes, a
      // refusal's shake or a hint, must animate like any other tap
      const selector = 'button:not([disabled]), [role=button], [role=radio], a[href]';
      return [...document.querySelectorAll(selector)]
        .filter((el) => visible(el) && getComputedStyle(el).pointerEvents !== 'none' && onTop(el))
        .map((el, index) => {
          el.dataset.tapIndex = String(index);
          const label = el.getAttribute('aria-label') || el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
          return {index, label: (el.id ? '#' + el.id + ' ' : '') + label};
        });
    },
    async tap(index) {
      const target = document.querySelector(`[data-tap-index="${index}"]`);
      if (!target) throw new Error('control ' + index + ' is gone');
      const before = new Map(),
        looping = new Set();
      for (const el of document.body.querySelectorAll('*')) {
        if (endless(el)) looping.add(el);
        else if (visible(el) && !isCanvas(el)) before.set(el, signature(el));
      }
      const inLoop = (el) => {
        for (let n = el; n; n = n.parentElement) if (looping.has(n) || endless(n)) return true;
        return false;
      };
      log = [];
      recording = true;
      target.click();
      // a tap may take a beat to start its motion; then let it finish
      await new Promise((r) => setTimeout(r, 120));
      await this.settle();
      recording = false;
      const viewTransition = log.some((e) => e.kind === 'view-transition');
      // the press pulse every button gets (kit/transitions.ts installPressFeedback) is no answer to a tap
      const pressPulse = (e) =>
        e.kind === 'waapi' &&
        e.target === target.closest('button, [role=button]') &&
        e.detail.frames.every((k) => Object.keys(k).every((key) => ['scale', 'offset', 'easing'].includes(key)));
      const animated = log
        .filter((e) => !pressPulse(e))
        .flatMap((e) => (e.target.isConnected ? [e.target] : [e.target, e.parent].filter(Boolean)));
      const changed = [];
      for (const el of document.body.querySelectorAll('*')) {
        if (!visible(el) || inLoop(el) || isCanvas(el)) continue;
        const was = before.get(el),
          now = signature(el);
        if (was && was.box === now.box && was.look === now.look) continue;
        const onlyMoved = !!was && was.look === now.look;
        const covered =
          viewTransition ||
          animated.some(
            (a) =>
              a === el ||
              a.contains(el) ||
              el.contains(a) ||
              (onlyMoved && el.parentElement && el.parentElement.contains(a)),
          );
        const detail = was && !onlyMoved ? ` (${was.look} → ${now.look})`.slice(0, 160) : '';
        changed.push({el, covered, why: (was ? (onlyMoved ? 'moved' : 'changed') : 'appeared') + detail});
      }
      const uncovered = changed
        .filter((c) => !c.covered)
        .filter((c, _, all) => !all.some((o) => o !== c && !o.covered && o.el.contains(c.el)))
        .map(
          ({el, why}) =>
            `${why} <${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} class="${el.getAttribute('class') ?? ''}">`,
        );
      // under reduced motion nothing may move, fades stay short, and a change of screen is only a cross fade
      const moving = log
        .filter(
          (e) =>
            !pressPulse(e) &&
            (e.kind === 'view-transition'
              ? e.detail.navigation !== 'fade'
              : e.detail.moves.length || e.detail.duration > 150),
        )
        .map(
          (e) =>
            `${e.kind} ${e.detail.name ?? e.detail.property ?? e.detail.navigation ?? ''} on <${e.target.tagName.toLowerCase()} class="${e.target.getAttribute('class') ?? ''}"> (${e.detail.moves?.join(' ') || e.detail.duration + 'ms'})`,
        );
      return {changed: changed.length, animations: animated.length, uncovered: uncovered.slice(0, 6), moving};
    },
  };
}

/** from the first moment: a sample game that ticks before its scene is up changes the prices, so the controls' names */
const HOLD_STILL = 'globalThis.paceScaleAtLoad = 500';

/**
 * Taps every control of every scene and calls `check(tap)` with {scene, label, result}; returns the count of taps.
 * Page errors fail the crawl.
 */
export async function crawlEveryTap(browser, {reducedMotion = 'no-preference', check}) {
  const jobs = [];
  const first = await newPhonePage(browser, {reducedMotion});
  await first.addInitScript(pageTools);
  await first.addInitScript(HOLD_STILL);
  await open(first);
  for (const scene of SCENES) {
    await first.evaluate(showScene, scene);
    await first.evaluate(() => window.__taps.settle());
    const controls = await first.evaluate(() => window.__taps.controls());
    assert(controls.length, 'scene ' + scene + ' has nothing to tap');
    for (const control of controls) jobs.push({scene, control});
  }
  await first.context().close();
  const mine = jobs.filter((_, i) => i % SHARD.count === SHARD.index - 1);

  const errors = [];
  let taps = 0;
  await Promise.all(
    Array.from({length: WORKERS}, async () => {
      const page = await newPhonePage(browser, {reducedMotion});
      await page.addInitScript(pageTools);
      await page.addInitScript(HOLD_STILL);
      while (mine.length) {
        const {scene, control} = mine.shift();
        // the scene resets the app's state itself: no need to clear storage and load twice
        await open(page, {settleMs: 0, keepSaved: true});
        await page.evaluate(showScene, scene);
        if (!(await page.evaluate(() => window.__taps.settle())))
          throw new Error(`${scene}: the page never settled (an animation that never ends?)`);
        const controls = await page.evaluate(() => window.__taps.controls());
        if (!controls.some((c) => c.index === control.index && c.label === control.label))
          throw new Error(`${scene}: control "${control.label}" is not there on a fresh copy of the scene`);
        const result = await page.evaluate((i) => window.__taps.tap(i), control.index);
        taps++;
        if (verbose) console.log(`${scene} :: ${control.label} → ${JSON.stringify(result)}`);
        check({scene, label: control.label, result});
      }
      errors.push(...page.errors);
      await page.context().close();
    }),
  );
  assert.deepEqual(errors, [], 'page errors');
  return taps;
}
