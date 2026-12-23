// Opens the app in Chromium as an iPhone would show it, once its modules expose window.T (src/main.ts).
// Tests run against one build of the app (`vite build --mode test`: the production bundle plus window.T), served
// statically. `npm test` builds it once for every file (test/support/setup.js passes APP_TEST_URL); a file run on its
// own builds its own.
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {build, preview} from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** iPhones the layout tests fit (points): the SE with Display Zoom, the SE, the base model, the Pro, the Pro Max. Insets: the status bar (Dynamic
    Island on all but the SE) and the home indicator. */
export const IPHONES = {
  seZoomed: {width: 320, height: 568, safeTop: 20, safeBottom: 0},
  se: {width: 375, height: 667, safeTop: 20, safeBottom: 0},
  base: {width: 393, height: 852, safeTop: 59, safeBottom: 34},
  pro: {width: 402, height: 874, safeTop: 62, safeBottom: 34},
  proMax: {width: 440, height: 956, safeTop: 62, safeBottom: 34},
};
/** a desktop browser window: the app shows as a centered phone-width column (kit/styles/kit.css --app-column-width) */
export const DESKTOP = {width: 1280, height: 800, safeTop: 0, safeBottom: 0, desktop: true};
/** the phone a test uses when the size is not the point */
export const PHONE = IPHONES.pro;

/** Builds the test bundle into a temporary folder and serves it; `close()` stops the server and removes the folder. */
export async function serveTestBuild() {
  const outDir = mkdtempSync(join(tmpdir(), 'app-test-'));
  await build({root, mode: 'test', logLevel: 'error', build: {outDir, emptyOutDir: true}});
  const server = await preview({root, logLevel: 'error', build: {outDir}, preview: {host: '127.0.0.1', port: 0}});
  return {
    url: server.resolvedUrls.local[0],
    server,
    outDir,
    close: async () => {
      await server.close();
      rmSync(outDir, {recursive: true, force: true});
    },
  };
}

let ownServer;
export const appUrl = async () => {
  if (process.env.APP_TEST_URL) return process.env.APP_TEST_URL;
  ownServer ??= serveTestBuild().then((served) => {
    // never keep a finished test process alive, and leave no build behind
    served.server.httpServer.unref();
    process.once('exit', () => rmSync(served.outDir, {recursive: true, force: true}));
    return served;
  });
  return (await ownServer).url;
};

/** Chromium with WebGL in software (CI runners have no GPU), so 3D scenes run. `webgl: false` turns WebGL off: each
    Stage shows its fallback and pages stop queueing for the one software GPU, several times lighter on a CI runner,
    for suites that never look at a 3D scene. */
export const launch = ({webgl = true} = {}) =>
  chromium.launch({
    // a machine whose Chromium is not the one Playwright pins (CHROMIUM_PATH unset: Playwright's own)
    executablePath: process.env.CHROMIUM_PATH,
    args: webgl ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--disable-gpu', '--disable-webgl'],
  });

/** A page sized like `phone` (IPHONES), with touch and the given reduced-motion preference. */
export async function newPhonePage(browser, {phone = PHONE, reducedMotion = 'no-preference', userAgent} = {}) {
  const context = await browser.newContext({
    viewport: {width: phone.width, height: phone.height},
    // 1×: CSS layout is the same at any pixel ratio, and software WebGL (no GPU on CI) costs a quarter as much
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: false,
    reducedMotion,
    userAgent,
  });
  const page = await context.newPage();
  // CSS env(safe-area-inset-*) is 0 in Chromium: the phone's insets stand in for it (kit/styles/kit.css --safe-*)
  await page.addInitScript(
    ({safeTop, safeBottom}) =>
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = `html:root{--safe-top:${safeTop}px;--safe-bottom:${safeBottom}px}`;
        document.head.append(style);
      }),
    phone,
  );
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  return page;
}

// Every CSS, WAAPI and View Transition animation plays this many times faster, so a tap does not wait for motion to
// land (Playwright taps only still elements). Timers are untouched: app waits shrink through T.pace (kit/pace).
const ANIMATION_SPEED = 10;
// the rate holds only while its devtools session stays attached: one per page, kept
const sessions = new WeakMap();
/** Sets how many times faster than real time the page's animations play, from now on and after reloads. */
export async function setAnimationSpeed(page, playbackRate) {
  if (!sessions.has(page)) sessions.set(page, page.context().newCDPSession(page));
  await (await sessions.get(page)).send('Animation.setPlaybackRate', {playbackRate});
}

/** Opens the app, fresh (nothing saved) unless `keepSaved`, and waits `settleMs` once its modules are up. */
export default async function open(page, {settleMs = 250, animationSpeed = ANIMATION_SPEED, keepSaved = false} = {}) {
  if (animationSpeed !== 1) await setAnimationSpeed(page, animationSpeed);
  await page.goto(await appUrl());
  if (!keepSaved) {
    // a reload that cuts off the test build's hundreds of modules on a busy machine has its next connections reset (index.html)
    await page.waitForFunction(() => window.T);
    const hadSaves = await page.evaluate(() => {
      const count = localStorage.length;
      localStorage.clear();
      // the page being left must not save once more before the reload (a slow machine gives it the time)
      if (count) Storage.prototype.setItem = () => {};
      return count > 0;
    });
    if (hadSaves) await page.reload();
  }
  // the sample's notifications start last, and would write over a scene shown before that
  await page.waitForFunction(
    () => window.T && (!T.hub?.isSample || (T.notifications.support && T.notifications.publicKey !== undefined)),
  );
  // every screen but Home comes a moment after it, and the way in when it is needed: a scene that clicks inside one must
  // not get there first
  await page.evaluate(async () => {
    await Promise.allSettled([window.T.loadEverythingLater?.(), window.T.loadWelcomeSteps?.()]);
  });
  await page.waitForTimeout(settleMs);
}

/** Waits until no finite animation runs (entrances landed); endless loops don't count. Use it instead of fixed waits. */
export const waitForStillness = (page, timeout = 15000) =>
  page.waitForFunction(
    () =>
      // a lazy sheet still loading has not started its entrance: nothing runs yet, but it is not still
      !(window.T?.sheets?.open ?? []).some((sheet) => sheet.load && !sheet.component) &&
      // a stage whose scene is on its way: it starts, or gives way to its fallback, which may move in
      !document.querySelector('canvas.stage:not([data-ready])') &&
      // something still on its way (a recap's words, after its picture)
      !document.querySelector('[data-screen] [aria-busy="true"]') &&
      !document
        .getAnimations()
        .some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity),
    null,
    {timeout, polling: 50},
  );
