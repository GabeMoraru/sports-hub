// The tap crawler shared by taps.js (every change animates) and motion.js (reduced motion moves nothing).
// It looks at every scene (test/support/scenes.js) for the visible controls a finger can reach, and taps each kind of
// control once (a click event from page JS, so a button's own :active press never counts), on a fresh copy of the scene,
// and reports what changed and what animated. Two controls are of one kind when the same markup, in the same state and
// place on the same screen or sheet, draws them: fifty prices on a board are one tap, not fifty. The first scene that
// has a kind is where it is tapped. The tab bar and Back are of one kind on every screen. TAPS_VERBOSE=1 prints every tap.
import assert from 'node:assert/strict';
import {availableParallelism} from 'node:os';
import open, {launch, newPhonePage} from './app.js';
import {HOLD_STILL, SCENES, showScene, WEBGL_SCENES} from './scenes.js';

// pages crawling at once: more than the cores, since a page mostly waits for its scene to come to rest
const WORKERS = Math.min(8, Math.ceil(availableParallelism() * 1.5));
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
  // what makes two controls the same to the crawler (the top of this file)
  const kindOf = (el, label) => {
    const state = ['pressed', 'selected', 'checked', 'expanded', 'disabled', 'current'].map((name) =>
      el.getAttribute('aria-' + name),
    );
    // the tab bar and Back are one part, wherever they stand
    if (/^(tab-\w+|back)$/.test(el.id)) return JSON.stringify([el.id, state]);
    const place = [];
    for (let node = el; node; node = node.parentElement)
      // the app's frame says what is around the screen (a dock, a foot), not what the control is
      if (!node.classList.contains('shell')) place.push(node.tagName + '.' + [...node.classList].sort().join('.'));
    const screen = document.querySelector('[data-screen]')?.dataset.screen;
    // one of its own (it has an id) may say another thing in another state: Skip, then Done
    return JSON.stringify([screen, el.id && el.id + label.replace(/[\d,.+-]+/g, '#'), state, place]);
  };
  // a canvas draws every frame without changing the DOM: never a "change" to cover, nor is what stands in for one here
  const isCanvas = (el) => el.tagName === 'CANVAS' || !!el.closest('.stageFallback');
  const quietFor = (ms) =>
    performance.now() - lastMutation > ms &&
    framesSinceMutation >= 3 &&
    // a stage whose scene is on its way will still change: it starts, or gives way to its fallback
    !document.querySelector('canvas.stage:not([data-ready])') &&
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
          // no frame in 5 seconds (3D drawn in software can take one or two): a page the browser has stopped drawing is not at rest, and must not be waited for forever
          const isDrawn = await Promise.race([
            nextFrame().then(() => true),
            new Promise((r) => setTimeout(r, 5000, false)),
          ]);
          if (isDrawn && quietFor(160)) return true;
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
          return {index, label: (el.id ? '#' + el.id + ' ' : '') + label, kind: kindOf(el, label)};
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
      // a height that folds open or closed slides everything under it, however deep that is nested
      const isFolding = log.some(
        (e) => e.kind === 'waapi' && Array.isArray(e.detail.frames) && e.detail.frames.some((k) => 'height' in k),
      );
      const changed = [];
      for (const el of document.body.querySelectorAll('*')) {
        if (!visible(el) || inLoop(el) || isCanvas(el)) continue;
        const was = before.get(el),
          now = signature(el);
        if (was && was.box === now.box && was.look === now.look) continue;
        const onlyMoved = !!was && was.look === now.look;
        const covered =
          viewTransition ||
          (onlyMoved && isFolding) ||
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

/** Runs `work(page, item)` for every item, on up to `workers` pages side by side. Page errors fail it. */
async function onPages(browser, {items, workers, reducedMotion}, work) {
  const waiting = [...items],
    errors = [];
  await Promise.all(
    Array.from({length: Math.min(workers, waiting.length)}, async () => {
      const page = await newPhonePage(browser, {reducedMotion});
      await page.addInitScript(pageTools);
      await page.addInitScript(HOLD_STILL);
      while (waiting.length) await work(page, waiting.shift());
      errors.push(...page.errors);
      await page.context().close();
    }),
  );
  assert.deepEqual(errors, [], 'page errors');
}
// the scene resets the app's state itself: no need to clear storage and load twice
const openForScene = (page) => open(page, {settleMs: 0, keepSaved: true});
/** the scene at rest on an open page: its controls */
async function controlsOf(page, scene) {
  await page.evaluate(showScene, scene);
  if (!(await page.evaluate(() => window.__taps.settle())))
    throw new Error(`${scene}: the page never settled (an animation that never ends?)`);
  return page.evaluate(() => window.__taps.controls());
}

/**
 * Taps every kind of control there is and calls `check(tap)` with {scene, label, result}; returns the count of taps.
 * Page errors fail the crawl.
 */
export async function crawlEveryTap({reducedMotion = 'no-preference', check}) {
  const seenKinds = new Set();
  const isNew = ({kind}) => !seenKinds.has(kind) && seenKinds.add(kind);
  let taps = 0;
  /** a page of its own at the scene, with the control on it */
  const openAt = async (page, scene, control) => {
    await openForScene(page);
    // a part whose code only now loads (the line after a bet) may come after the page first looked at rest
    const isThere = (controls) => controls.some((c) => c.index === control.index && c.label === control.label);
    for (const giveUpAt = Date.now() + 5000; !isThere(await controlsOf(page, scene));)
      assert.ok(
        Date.now() < giveUpAt,
        `${scene}: control "${control.label}" is not there on a fresh copy of the scene`,
      );
  };
  const tap = async (page, scene, control) => {
    const result = await page.evaluate((i) => window.__taps.tap(i), control.index);
    taps++;
    if (verbose) console.log(`${scene} :: ${control.label} → ${JSON.stringify(result)}`);
    check({scene, label: control.label, result});
  };
  const crawl = async (webgl, work) => {
    const browser = await launch({webgl});
    try {
      await work(browser);
    } finally {
      await browser.close();
    }
  };

  await crawl(false, async (browser) => {
    const found = new Map(),
      openPages = new Set();
    await onPages(browser, {items: SCENES, workers: WORKERS, reducedMotion}, async (page, scene) => {
      // only looked at: one page after another scene shows the same controls. Each tap below gets a fresh page, which
      // must have the control too
      if (!openPages.has(page)) await openForScene(page);
      openPages.add(page);
      const controls = await controlsOf(page, scene);
      assert(controls.length, 'scene ' + scene + ' has nothing to tap');
      found.set(scene, controls);
    });
    // in the scenes' own order, whichever page was done first: every run taps the same
    const jobs = SCENES.flatMap((scene) =>
      found
        .get(scene)
        .filter(isNew)
        .map((control) => ({scene, control})),
    );
    await onPages(browser, {items: jobs, workers: WORKERS, reducedMotion}, async (page, {scene, control}) => {
      await openAt(page, scene, control);
      await tap(page, scene, control);
    });
  });
  // With reduced motion a scene of WebGL is a still, with nothing to skip or watch again. One page at a time: software 3D is
  // one GPU for all pages, so side by side they take as long in all, and on a busy machine each waits so long for its frames
  // that it seems never to settle
  if (reducedMotion !== 'reduce' && WEBGL_SCENES.length)
    await crawl(true, (browser) =>
      onPages(browser, {items: WEBGL_SCENES, workers: 1, reducedMotion}, async (page, scene) => {
        await openForScene(page);
        const [first, ...others] = (await controlsOf(page, scene)).filter(isNew);
        // the page just looked at is as fresh as another
        if (first) await tap(page, scene, first);
        for (const control of others) {
          await openAt(page, scene, control);
          await tap(page, scene, control);
        }
      }),
    );
  return taps;
}
