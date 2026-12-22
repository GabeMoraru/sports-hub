/* Offline launch and new deploys for the Home Screen app (production bundles only; started by src/main.ts).
   The caller decides when a reload is safe (main.ts: no sheet open, nothing mid-edit).
   - registerServiceWorker: public/sw.js, so the app launches offline; it also caches what this first load fetched.
     A newer one waits until the app is in the background or closed.
   - watchForNewBuild: iOS keeps a Home Screen app paused in the background for days. At launch, each time it comes
     back, and every IDLE_CHECK_MS while it sits open untouched for IDLE_BEFORE_RELOAD_MS, the page is fetched again and,
     when it names another build, the app reloads, but only when the caller's canReloadNow() and every guard
     (addReloadGuard: e.g. a sign-in mid-flight) agree and nothing was tapped meanwhile; otherwise the next chance
     tries again. Nothing is lost: saves are written on every change (kit/persisted.svelte.ts, and the account's copy
     catches up after the reload), and the user comes back to the same screen (onReloadForNewBuild, kit/navigation).
     The launch check catches a launch that showed the worker's saved page (a slow network: public/sw.js).
     A lazy chunk this build named that is gone from the server (vite:preloadError) reloads onto the new build at once,
     at most once per RELOAD_LOOP_GUARD_MS.
   public/sw.js lets the check (cache: 'no-store') through to the network. Every URL is relative: GitHub Pages serves
   the app under /<slug>/. */
import appConfig from '../../app.config.ts';

const RELOADED_AT_SESSION_KEY = appConfig.slug + '.reloadedForNewBuildAt';
/** a second reload this soon after the last one would loop: the failure is not a deploy */
const RELOAD_LOOP_GUARD_MS = 30_000;

/** while open, how often an untouched app asks the server for a new build */
const IDLE_CHECK_MS = 3 * 60_000;
/** how long untouched before an open app may reload under the user's eyes */
const IDLE_BEFORE_RELOAD_MS = 60_000;

const reloadGuards = new Set<() => boolean>();
/** A kit module or the app says when a reload would cost something (true: not now). Returns the removal. */
export function addReloadGuard(reloadWouldLoseSomething: () => boolean) {
  reloadGuards.add(reloadWouldLoseSomething);
  return () => reloadGuards.delete(reloadWouldLoseSomething);
}
const beforeReloadCallbacks = new Set<() => void>();
/** Runs `prepare` just before a reload onto a new build (save where the user is, to restore it after). */
export function onReloadForNewBuild(prepare: () => void) {
  beforeReloadCallbacks.add(prepare);
}
/** set across our own reload (sessionStorage outlives a reload, not an app kill): the next load restores the place */
export const RELOADED_FOR_NEW_BUILD_KEY = appConfig.slug + '.reloadedForNewBuild';
function reloadOntoNewBuild() {
  isReloadingForNewBuild = true;
  for (const prepare of beforeReloadCallbacks) prepare();
  try {
    sessionStorage.setItem(RELOADED_FOR_NEW_BUILD_KEY, '1');
  } catch {}
  location.reload();
}
/** true once, on the first load after a reload onto a new build (then cleared) */
export function justReloadedForNewBuild(): boolean {
  try {
    const reloaded = sessionStorage.getItem(RELOADED_FOR_NEW_BUILD_KEY) === '1';
    sessionStorage.removeItem(RELOADED_FOR_NEW_BUILD_KEY);
    return reloaded;
  } catch {
    return false;
  }
}

let isReloadingForNewBuild = false;
/** true once a reload onto the new build has started: callers can stay quiet about a failed lazy import */
export const reloadForNewBuildHasStarted = () => isReloadingForNewBuild;

/** the entry script a page's HTML loads: its content-hashed name changes with every build */
const entryScriptOf = (root: ParentNode) => root.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';

/** Asks the server for the live page; true when it loads a different build than this page does. */
async function serverHasNewerBuild(): Promise<boolean> {
  void navigator.serviceWorker
    ?.getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {});
  // no-store: past the HTTP cache (GitHub Pages keeps pages 10 minutes) and the service worker
  const response = await fetch('./', {cache: 'no-store'});
  if (!response.ok) throw new Error(`live page check failed: HTTP ${response.status}`);
  const liveEntryScript = entryScriptOf(new DOMParser().parseFromString(await response.text(), 'text/html'));
  return liveEntryScript !== '' && liveEntryScript !== entryScriptOf(document);
}

/** After a failed lazy import: loads the page again, on the same screen, at most once per RELOAD_LOOP_GUARD_MS. */
export function reloadAfterMissingChunk() {
  if (!navigator.onLine) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT_SESSION_KEY) ?? 0) < RELOAD_LOOP_GUARD_MS) return;
    sessionStorage.setItem(RELOADED_AT_SESSION_KEY, String(Date.now()));
  } catch {
    // no storage, so no guard against a loop: leave the error to the import's caller
    return;
  }
  reloadOntoNewBuild();
}

/** Production bundles: reload onto a new deploy at launch or when the app comes back from the background and
    canReloadNow() says nothing would be lost, or at once when this page's lazy code is gone from the server. Call
    once, at launch. */
export function watchForNewBuild(canReloadNow: () => boolean) {
  let tappedSinceReturn = false,
    lastTouchedAt = Date.now();
  addEventListener(
    'pointerdown',
    () => {
      tappedSinceReturn = true;
      lastTouchedAt = Date.now();
    },
    {capture: true, passive: true},
  );
  addEventListener('keydown', () => (lastTouchedAt = Date.now()), {capture: true, passive: true});
  const nothingWouldBeLost = () => canReloadNow() && ![...reloadGuards].some((wouldLose) => wouldLose());
  addEventListener('vite:preloadError', () => {
    serverHasNewerBuild()
      .then((hasNewerBuild) => hasNewerBuild && reloadAfterMissingChunk())
      .catch((error: unknown) => console.warn('New build check failed', error));
  });
  function reloadIfServerHasNewerBuild() {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    tappedSinceReturn = false;
    serverHasNewerBuild()
      .then((hasNewerBuild) => {
        // checked after the fetch: the player may have started something while it was in flight
        if (!hasNewerBuild || tappedSinceReturn || !nothingWouldBeLost()) return;
        // the page now matches the server, so this can't loop
        reloadOntoNewBuild();
      })
      .catch((error: unknown) => console.warn('New build check failed', error));
  }
  document.addEventListener('visibilitychange', reloadIfServerHasNewerBuild);
  reloadIfServerHasNewerBuild();
  // left open and untouched (a phone on the desk, a screen being read): a deploy still arrives
  setInterval(() => {
    if (Date.now() - lastTouchedAt >= IDLE_BEFORE_RELOAD_MS) reloadIfServerHasNewerBuild();
  }, IDLE_CHECK_MS);
}

/** Production only: registers public/sw.js for offline launch, then hands it the URLs this first load fetched before
    the worker was in control, so the next launch works offline too. Rejects when registration fails. */
export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('Service workers are unavailable: no offline launch');
  const registration = await navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready);
  registration.active?.postMessage({
    cache: [location.href, ...performance.getEntriesByType('resource').map((entry) => entry.name)],
  });
  // a new build's worker takes over while the app is in the background: no page is being opened then. Leaving the page
  // hides it too, but the next one is already on its way.
  let isLeaving = false;
  addEventListener('pagehide', () => (isLeaving = true));
  addEventListener('pageshow', () => (isLeaving = false));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && !isLeaving && !isReloadingForNewBuild)
      registration.waiting?.postMessage({takeOver: true});
  });
}
