// The production bundle as GitHub Pages serves it (under /<slug>/, pages cached max-age=600): it boots without errors;
// its service worker (public/sw.js) precaches every built file, so a lazy part never opened online (the bet slip's 3D counter)
// still opens offline; a slow network launches from the cache; pruning drops only older builds' files; and a new
// deploy reaches the app (src/kit/update.ts): on return from the background, never under a tap since the return or an
// open sheet, and a relaunch gets past the HTTP cache. The first load keeps to a budget, and a screen whose code is still on
// its way answers a tap all the same (src/ui/laterScreens.svelte.ts).
// Run: node test/build.js. The other tests use the test build (window.T, no service worker); this one boots the bundle
// as published.
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {svelte} from '@sveltejs/vite-plugin-svelte';
import {build} from 'vite';
import appConfig from '../app.config.ts';
import {appShellPlugin, preloadBackendPlugin} from '../scripts/app-shell.js';
import {launch, newPhonePage} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import {buildWithoutFirebase} from './support/publishedBuild.js';

const root = fileURLToPath(new URL('..', import.meta.url));
// two deploys: the same app, its scripts under new names (as any code change gives them)
const currentDir = mkdtempSync(join(tmpdir(), 'app-dist-')),
  nextDir = mkdtempSync(join(tmpdir(), 'app-dist-next-'));
const nextNames = 'assets/[name]-next-[hash].js';
await Promise.all([
  buildWithoutFirebase({outDir: currentDir}),
  buildWithoutFirebase({
    outDir: nextDir,
    rolldownOptions: {output: {entryFileNames: nextNames, chunkFileNames: nextNames}},
  }),
]);
/** every file the worker must precache: what sw-config.js lists, read back from the build */
const precacheFilesOf = (dir) => {
  const config = readFileSync(join(dir, 'sw-config.js'), 'utf8');
  return JSON.parse(config.match(/PRECACHE_FILES = (\[.*\]);/)[1]);
};
const precacheFiles = precacheFilesOf(currentDir);
assert.ok(
  precacheFiles.some((file) => /^assets\/counter-.+\.js$/.test(file)),
  `the lazy 3D scene is precached: ${precacheFiles}`,
);
for (const file of precacheFiles) assert.ok(existsSync(join(currentDir, file)), `precached ${file} exists`);

// what a first visit downloads before Home shows, gzipped: the scripts and styles index.html names and whatever those scripts
// import statically. Over budget: look for a static import that should be lazy before raising it (three.js once came in
// with one constant of a scene)
{
  const FIRST_SCRIPTS_KB = 104,
    FIRST_STYLES_KB = 13,
    LATER_SCREENS_KB = 84;
  const read = (file) => readFileSync(join(currentDir, file), 'utf8');
  const page = read('index.html');
  const scripts = new Set([...page.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map(([, file]) => file));
  // a Set also visits what is added on the way
  for (const file of scripts)
    for (const [, name] of read(file).matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g))
      scripts.add('assets/' + name);
  const styles = [...page.matchAll(/href="\.\/(assets\/[^"]+\.css)"/g)].map(([, file]) => file);
  const kilobytesOf = (files) => [...files].reduce((sum, file) => sum + gzipSync(read(file)).length, 0) / 1000;
  assert.ok(![...scripts, ...styles].some((file) => /WelcomeSteps/.test(file)), 'a member never fetches the way in');
  const later = precacheFiles.filter((file) => /^assets\/later-.+\.js$/.test(file));
  assert.equal(later.length, 1, 'the later screens are one chunk');
  assert.ok(!scripts.has(later[0]), 'the later screens wait for the first one');
  for (const file of scripts)
    assert.doesNotMatch(read(file), /Multiple instances of Three\.js/, `no three.js in ${file}`);
  for (const [what, files, budget] of [
    ['first scripts', scripts, FIRST_SCRIPTS_KB],
    ['first styles', styles, FIRST_STYLES_KB],
    ['later screens', later, LATER_SCREENS_KB],
  ]) {
    const size = kilobytesOf(files);
    assert.ok(
      files.size !== 0 && size > 1 && size <= budget,
      `${what}: ${size.toFixed(1)} kB gzipped, budget ${budget}`,
    );
    console.log(`Passed budget: ${what} ${size.toFixed(1)} of ${budget} kB`);
  }
}

// with Firebase set up (a made-up key; only the files are looked at, nothing is contacted): the page names Firebase's code so
// it loads beside the entry, the Realtime Database is apart from it, and the worker keeps both. Off, it keeps neither
{
  const withFirebase = {...appConfig, firebase: {...appConfig.firebase, apiKey: 'made-up'}};
  const dir = mkdtempSync(join(tmpdir(), 'app-dist-firebase-'));
  await build({
    root,
    configFile: false,
    base: './',
    logLevel: 'error',
    plugins: [
      svelte(),
      appShellPlugin(withFirebase),
      preloadBackendPlugin(withFirebase, ['/src/app/firebaseSource.ts']),
    ],
    build: {outDir: dir, emptyOutDir: true},
  });
  const page = readFileSync(join(dir, 'index.html'), 'utf8');
  const preloaded = [...page.matchAll(/<link rel="modulepreload"[^>]*href="\.\/([^"]+)"/g)].map(([, file]) => file);
  const code = Object.fromEntries(preloaded.map((file) => [file, readFileSync(join(dir, file), 'utf8')]));
  const has = (words) => Object.values(code).some((text) => text.includes(words));
  assert.ok(has('identitytoolkit.googleapis.com') && has('firestore.googleapis.com'), `preloaded: ${preloaded}`);
  assert.ok(has('boards/'), 'the app’s own source loads with it');
  assert.ok(!has('serverTimeOffset'), 'the Realtime Database waits until something live is watched');
  const kept = precacheFilesOf(dir);
  const live = kept.filter(
    (file) => file.endsWith('.js') && readFileSync(join(dir, file), 'utf8').includes('serverTimeOffset'),
  );
  assert.equal(live.length, 1, 'its code is one file, kept for offline');
  for (const file of preloaded) assert.ok(kept.includes(file), `${file} is precached`);
  assert.ok(
    !precacheFiles.some((file) => /^assets\/firebase/.test(file) && !/firebaseSource/.test(file)),
    'off: not kept',
  );
  assert.doesNotMatch(readFileSync(join(currentDir, 'index.html'), 'utf8'), /modulepreload[^>]*firebase/);
  rmSync(dir, {recursive: true, force: true});
  console.log('Passed Firebase’s code loads beside the entry');
}

// a static host like GitHub Pages, under the app's sub-path: a missing file is a 404, a deploy swaps every file at once
const BASE = `/${appConfig.slug}/`;
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
let servedDir = currentDir,
  isServerDown = false,
  pageDelayMs = 0,
  delayedPagesInFlight = 0,
  delayedPagesLanded = 0;
const server = createServer(async (request, response) => {
  if (isServerDown) return response.writeHead(503, {'content-type': 'text/html'}).end('Service unavailable');
  let path = decodeURIComponent(new URL(request.url, 'http://host').pathname);
  if (!path.startsWith(BASE)) return response.writeHead(404).end();
  path = path.slice(BASE.length) || 'index.html';
  const isPage = extname(path) === '.html';
  if (isPage && pageDelayMs) {
    delayedPagesInFlight++;
    await new Promise((resolve) => setTimeout(resolve, pageDelayMs));
    delayedPagesInFlight--;
    delayedPagesLanded++;
  }
  const file = join(servedDir, path);
  if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  // GitHub Pages lets browsers keep a page for 10 minutes
  const caching = isPage ? {'cache-control': 'max-age=600'} : {};
  response
    .writeHead(200, {'content-type': TYPES[extname(path)] ?? 'application/octet-stream', ...caching})
    .end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const appUrl = `http://127.0.0.1:${server.address().port}${BASE}`;
/** the entry script the open page loaded: its name tells the two deploys apart */
const entryScript = (page) => page.locator('script[type="module"][src]').getAttribute('src');
const cachedPaths = (page) =>
  page.evaluate(
    async (cacheName) => (await (await caches.open(cacheName)).keys()).map((r) => new URL(r.url).pathname),
    appConfig.slug,
  );
const HOME = '[data-screen=home]';
/** waits (polling: page.waitForFunction would take an async check's promise as truthy) until `check` holds */
async function eventually(check, what, timeoutMs = 15000) {
  for (const giveUpAt = Date.now() + timeoutMs; ; await new Promise((resolve) => setTimeout(resolve, 100))) {
    if (await check()) return;
    assert.ok(Date.now() < giveUpAt, what);
  }
}

const browser = await launch();
try {
  const page = await newPhonePage(browser);
  // the production bundle, but never a real Firebase project: its sign-in iframe holds the page's load event
  await page.context().addInitScript(fakeFirebase);
  const {errors} = page;
  page.on('requestfailed', (request) => {
    // whatever a reload cuts off while it loads is not the app's failure (a missing file is a 404, never this)
    if (request.url().endsWith(BASE) || request.failure()?.errorText === 'net::ERR_ABORTED') return;
    // the tab icon: the browser asks for it whenever it likes, so going offline can cut it off (assets.js checks the file)
    if (request.url().endsWith('/icons/icon-192.png')) return;
    errors.push('failed ' + request.url());
  });
  await page.goto(appUrl);
  await page.waitForSelector(HOME, {timeout: 15000});
  assert.equal(await page.evaluate(() => 'T' in window), false, 'the published bundle exposes no window.T');
  assert.deepEqual(errors, []);
  console.log('Passed production bundle boot');

  // the app's own script is lost on the way (nothing of the app runs to notice): the page says so and loads itself again
  {
    const context = await browser.newContext({serviceWorkers: 'block'});
    await context.addInitScript(fakeFirebase);
    const cutOff = await context.newPage();
    await cutOff.route(/\/assets\/index-[^/]+\.js/, (route) => route.abort('connectionreset'), {times: 1});
    await cutOff.goto(appUrl);
    await cutOff.getByText('Trying again').waitFor();
    await cutOff.waitForSelector(HOME, {timeout: 15000});
    await context.close();
    console.log('Passed a launch whose script was lost loads itself again');
  }

  // the worker precaches every built file (lazy chunks too) once installed
  await page.evaluate(() => navigator.serviceWorker.ready);
  await eventually(async () => {
    const cachedNames = (await cachedPaths(page)).map((path) => path.split('/').pop());
    return precacheFiles.every((file) => cachedNames.includes(file.split('/').pop()));
  }, 'every built file is precached in 15 s');
  console.log('Passed service worker precaches the build');

  // offline: the app launches from the cache, and the bet slip's 3D counter, never opened online, opens and draws
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector(HOME, {timeout: 15000});
  await page.click('#tab-odds');
  // a game still to come: a live line may lock under the finger, and the tap is rightly ignored
  await page.locator('[data-screen=odds] .flap[aria-label^="Cowboys"]').first().click();
  await page.click('#openSlip');
  await page.waitForSelector('[data-screen=slip] canvas.stage[data-ready]', {timeout: 15000});
  await page.click('#back');
  await page.click('#tab-home');
  await page.waitForSelector(HOME, {timeout: 15000});
  // and the way in, which this member's launch never fetched
  await page.goto(appUrl + '?scenario=signedOut');
  await page.waitForSelector('#signInWithGoogle', {timeout: 15000});
  await page.goto(appUrl);
  await page.waitForSelector(HOME, {timeout: 15000});
  assert.deepEqual(errors, []);
  console.log('Passed offline launch opens the lazy 3D bet slip and the way in');

  // a weak signal: the page answers late, so the launch shows the cached copy
  await page.context().setOffline(false);
  pageDelayMs = 5000;
  await page.reload({waitUntil: 'commit'});
  await page.waitForSelector(HOME, {timeout: 15000});
  assert.equal(delayedPagesLanded, 0, 'a slow network launches from the cache');
  pageDelayMs = 0;
  // the late page still lands (and refreshes the cached copy); the next load of that page waits for it
  await eventually(() => delayedPagesInFlight === 0, 'the late page lands');
  console.log('Passed slow network launches from the cache');

  // the server answers with an error: the launch shows the cached copy
  isServerDown = true;
  await page.reload();
  await page.waitForSelector(HOME, {timeout: 15000});
  isServerDown = false;
  console.log('Passed a server error launches from the cache');

  // a new page whose files cannot be had: the last one stays for the next offline launch
  const halfPage = 'half-deploy.html';
  writeFileSync(join(currentDir, halfPage), '<script type="module" src="./assets/never-came.js"></script>');
  await page.evaluate(async (address) => {
    const frame = document.createElement('iframe');
    frame.src = address;
    document.body.append(frame);
    await new Promise((loaded) => (frame.onload = loaded));
  }, halfPage);
  await page.waitForTimeout(500);
  assert.ok(!(await cachedPaths(page)).some((path) => path.endsWith(halfPage)), 'a page is kept only with its files');
  console.log('Passed a page is saved after its files');

  // back after 31 days: an older build's files are dropped, never the ones the cached page loads (lazy chunks included)
  await page.evaluate(
    async ({base, cacheName}) => {
      const cache = await caches.open(cacheName),
        longAgo = String(Date.now() - 31 * 864e5);
      const aged = async (response) => {
        const headers = new Headers(response.headers);
        headers.set('x-cached-at', longAgo);
        return new Response(await response.blob(), {headers});
      };
      for (const request of await cache.keys())
        if (request.url.includes('/assets/')) await cache.put(request, await aged(await cache.match(request)));
      await cache.put(
        base + 'assets/older-build.js',
        await aged(new Response('', {headers: {'content-type': 'text/javascript'}})),
      );
    },
    {base: new URL(appUrl).href, cacheName: appConfig.slug},
  );
  // any navigation online prunes; one that doesn't boot the app, so no launch stamps its files again first
  await page.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.src = './manifest.webmanifest';
    document.body.append(frame);
  });
  await eventually(
    async () => !(await cachedPaths(page)).some((path) => path.endsWith('/older-build.js')),
    'an older build is pruned',
    10000,
  );
  const keptNames = (await cachedPaths(page)).map((path) => path.split('/').pop());
  for (const file of precacheFiles) assert.ok(keptNames.includes(file.split('/').pop()), `${file} kept`);
  console.log('Passed prune drops only older builds');

  // back from the background (and, with `tap`, a tap right after)
  const comeBack = (tap) =>
    page.evaluate((tap) => {
      window.stillHere = true;
      document.dispatchEvent(new Event('visibilitychange'));
      if (tap) document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    }, tap);
  const stays = async (why) => {
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => window.stillHere), true, why);
  };
  const reloadsOnto = async (next, screen = HOME) => {
    await Promise.all([page.waitForEvent('load'), comeBack(false)]);
    (next ? assert.match : assert.doesNotMatch)(await entryScript(page), /-next-/);
    await page.waitForSelector(screen, {timeout: 15000});
  };

  await comeBack(false);
  await stays('no new deploy: no reload');
  // the first return after a deploy: the worker still holds the old page, so the check must reach the network
  // ...from a screen deep in the app: the reload lands back on it
  // (a filled bet slip holds the reload back, so not from there)
  const GAME = '[data-screen=game]';
  await page.click('#tab-odds');
  await page.locator('button.opener').first().click();
  await page.waitForSelector(GAME, {timeout: 15000});
  servedDir = nextDir;
  await reloadsOnto(true, GAME);
  await page.click('#back');
  await page.click('#tab-home');
  await page.waitForSelector(HOME);
  console.log('Passed a return after a deploy reloads onto it, on the same screen');

  servedDir = currentDir;
  await comeBack(true);
  await stays('a tap since the return: no reload under the finger');
  await page.click('#tab-profile');
  await page.click('#openSettings');
  await page.waitForSelector('[role=dialog]');
  await comeBack(false);
  await stays('a sheet is open: no reload');
  await page.click('#closeSheet');
  await page.waitForSelector('[role=dialog]', {state: 'detached'});
  await reloadsOnto(false, '[data-screen=profile]');
  // its trophy case is still loading: left now, that would count as a failed request
  await page.waitForSelector('[data-screen=profile] canvas.stage[data-ready]', {timeout: 15000});
  console.log('Passed no reload under a tap or an open sheet; the next return reloads');

  // a relaunch while the HTTP cache still holds the old page (max-age=600) opens the new deploy
  servedDir = nextDir;
  await page.goto(appUrl);
  await page.waitForSelector(HOME);
  assert.match(await entryScript(page), /-next-/, 'a relaunch gets past the HTTP cache onto the new deploy');
  console.log('Passed a relaunch after a deploy opens it');

  // the deploy's worker saves its files and waits: taking over at once would stop the old one while it opens a page, which
  // then never comes. It takes over when the app goes to the background
  const isWorkerWaiting = () => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
  await eventually(isWorkerWaiting, 'the new worker waits');
  await page.waitForTimeout(500);
  assert.equal(await isWorkerWaiting(), true, 'it does not take over by itself');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {value: 'hidden', configurable: true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState;
  });
  await eventually(async () => !(await isWorkerWaiting()), 'in the background, it takes over');
  console.log('Passed a new worker takes over in the background only');

  // the page takes longer than the worker waits (NAVIGATION_TIMEOUT_MS): the launch shows the saved page, then the
  // launch check reloads onto the deploy
  pageDelayMs = 3500;
  servedDir = currentDir;
  // not until it has loaded: on a busy machine the reload comes before that
  await page.goto(appUrl, {waitUntil: 'commit'});
  assert.match(await entryScript(page), /-next-/, 'a slow launch shows the saved page');
  await eventually(async () => !/-next-/.test(await entryScript(page)), 'the launch check reloads onto the deploy');
  pageDelayMs = 0;
  await page.waitForSelector(HOME);
  console.log('Passed a slow launch that showed the saved page reloads onto the new deploy');

  // left open and untouched: a deploy still arrives (the idle check), with no return from the background
  const idleContext = await browser.newContext({viewport: {width: 402, height: 874}, serviceWorkers: 'block'});
  await idleContext.addInitScript(fakeFirebase);
  const idle = await idleContext.newPage();
  await idle.clock.install();
  servedDir = currentDir;
  await idle.goto(appUrl);
  await idle.waitForSelector(HOME);
  servedDir = nextDir;
  await Promise.all([idle.waitForEvent('load', {timeout: 15000}), idle.clock.fastForward('04:00')]);
  assert.match(await idle.locator('script[type="module"][src]').getAttribute('src'), /-next-/);
  await idleContext.close();
  console.log('Passed an idle open app reloads onto a new deploy');

  // a tap that comes before the later screens do: a bare screen at once, then the real one in its place; and when they
  // cannot be fetched it says so, until the connection is back
  servedDir = currentDir;
  for (const isLost of [false, true]) {
    const context = await browser.newContext({viewport: {width: 402, height: 874}, serviceWorkers: 'block'});
    await context.addInitScript(fakeFirebase);
    const early = await context.newPage();
    let arrive,
      isBack = false;
    const arrival = new Promise((resolve) => (arrive = resolve));
    await early.route(/\/later-[^/]+\.js/, async (route) => {
      await arrival;
      if (isLost && !isBack) return route.abort();
      return route.continue();
    });
    await early.goto(appUrl);
    await early.waitForSelector(HOME);
    await early.click('#tab-standings');
    await early.waitForSelector('[data-screen=coming]', {timeout: 5000});
    arrive();
    if (isLost) {
      await early.getByRole('alert').waitFor();
      isBack = true;
      await early.evaluate(() => void dispatchEvent(new Event('online')));
    }
    await early.waitForSelector('[data-screen=standings]', {timeout: 15000});
    assert.equal(await early.locator('[data-screen=coming]').count(), 0);
    await context.close();
  }
  console.log('Passed a tap before the later screens have come');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  for (const dir of [currentDir, nextDir]) rmSync(dir, {recursive: true, force: true});
}
