// Run with Playwright. public/sw.js and notifications, in the published bundle with its real worker: Chromium hands it
// pushes through the DevTools protocol. Whatever arrives, something is shown; a newer one with the same tag takes the
// older one's place; the icon's number; a tap goes to a known screen, in the open app or a new window, never to an address
// from a push; what was watched leaves the list; and an address with a place opens offline.
/* global WindowClient, ExtendableEvent -- in the worker */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join} from 'node:path';
import appConfig from '../app.config.ts';
import {
  newsMessage,
  oddsChangedMessage,
  payloadOf,
  resultsMessage,
  TEST_MESSAGE,
} from '../functions/src/push/messages.ts';
import {launch, newPhonePage} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import {buildWithoutFirebase} from './support/publishedBuild.js';

const dir = mkdtempSync(join(tmpdir(), 'app-push-'));
await buildWithoutFirebase({outDir: dir});
const BASE = `/${appConfig.slug}/`;
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png'};
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://host').pathname;
  const file = join(dir, path.slice(BASE.length) || 'index.html');
  if (!path.startsWith(BASE) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, {'content-type': TYPES[extname(file)] ?? 'application/octet-stream'}).end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const appUrl = origin + BASE;

async function eventually(read, isRight, what) {
  for (const giveUpAt = Date.now() + 15000; ; await new Promise((resolve) => setTimeout(resolve, 100))) {
    const found = await read();
    if (isRight(found)) return found;
    assert.ok(Date.now() < giveUpAt, `${what}: ${JSON.stringify(found)}`);
  }
}

const browser = await launch({webgl: false});
try {
  const page = await newPhonePage(browser);
  const context = page.context();
  await context.grantPermissions(['notifications'], {origin});
  await context.addInitScript(fakeFirebase);
  const cdp = await context.newCDPSession(page);
  const registrations = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', (event) => registrations.push(...event.registrations));
  await cdp.send('ServiceWorker.enable');
  await page.goto(appUrl + '?scenario=bigWinWaiting');
  await page.waitForSelector('[data-screen=home]');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const [worker] = context.serviceWorkers().length
    ? context.serviceWorkers()
    : [await context.waitForEvent('serviceworker')];
  // what the worker does outside itself is written down: Chromium has no icon badge here, and lets a worker open or focus a
  // window only in a person's tap
  await worker.evaluate(() => {
    self.done = {badges: [], opened: [], focused: 0};
    self.navigator.setAppBadge = async (count) => void self.done.badges.push(count);
    self.navigator.clearAppBadge = async () => void self.done.badges.push(0);
    self.clients.openWindow = async (address) => void self.done.opened.push(address);
    WindowClient.prototype.focus = async function () {
      if (self.done.refusesFocus) throw new TypeError('refused');
      self.done.focused++;
      return this;
    };
    // The list is kept here, by tag as a phone does: Playwright's headless shell (CI's browser) refuses every notification,
    // and a busy headless Chromium loses some it has just said are shown. One that may show them is still asked to, so it
    // refuses what is not valid.
    const list = new Map();
    const show = ServiceWorkerRegistration.prototype.showNotification;
    self.registration.showNotification = async (title, options) => {
      if (Notification.permission === 'granted') await show.call(self.registration, title, options);
      const key = options.tag || Symbol('no tag');
      list.set(key, {...options, title, close: () => list.delete(key)});
    };
    self.registration.getNotifications = async () => [...list.values()];
  });
  const {registrationId} = await eventually(
    () => registrations.at(-1),
    Boolean,
    'the worker is registered with the browser',
  );
  const deliver = (data) =>
    cdp.send('ServiceWorker.deliverPushMessage', {
      origin,
      registrationId,
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
  const shown = () =>
    worker.evaluate(async () =>
      (await self.registration.getNotifications()).map(({title, body, tag, silent, data}) => ({
        title,
        body,
        tag,
        silent,
        place: data?.place ?? null,
      })),
    );
  const shows = (title) => eventually(shown, (list) => list.some((one) => one.title === title), 'shows ' + title);
  const clear = () =>
    worker.evaluate(async () => (await self.registration.getNotifications()).forEach((one) => one.close()));
  const tap = () =>
    worker.evaluate(async () => {
      const [notification] = await self.registration.getNotifications();
      const event = new ExtendableEvent('notificationclick');
      event.notification = notification;
      let work;
      // only a real event may be waited for
      event.waitUntil = (promise) => (work = promise);
      self.dispatchEvent(event);
      await work;
    });
  /** as the server sends them (src/model/push.ts PushPayload) */
  const push = (screen, title, more = {}) => ({
    ...{kind: 'results', title, body: 'Open Sports Hub to watch.', tag: 'results', path: {screen}},
    web_push: 8030,
    notification: {title, body: '', tag: 'results', lang: 'en', silent: true, navigate: `${appConfig.siteUrl}?open=x`},
    ...more,
  });

  await deliver(push('standings', 'One', {badge: 1}));
  const [one] = await shows('One');
  assert.deepEqual(one, {
    ...{title: 'One', body: 'Open Sports Hub to watch.', tag: 'results', silent: true, place: 'standings'},
  });
  await deliver(push('standings', 'Two', {badge: 2}));
  assert.equal((await shows('Two')).length, 1, 'the same tag: in its place');
  await deliver(push('bracket', 'Test', {kind: 'test', tag: 'test'}));
  assert.equal((await shows('Test')).length, 2, 'another tag: beside it, whatever its kind');
  assert.deepEqual(await worker.evaluate(() => self.done.badges), [1, 2], 'no number: left as it is');
  await deliver(push('standings', 'None', {badge: 0}));
  await eventually(
    () => worker.evaluate(() => self.done.badges.join()),
    (badges) => badges === '1,2,0',
    'badge off',
  );
  console.log('Passed shown, replaced and counted');

  for (const broken of [
    '',
    'not json',
    'null',
    '42',
    '[]',
    '{}',
    {title: 7, badge: 'x', path: 'https://example.com'},
  ]) {
    await clear();
    await deliver(broken);
    const [fallback] = await shows(appConfig.name);
    assert.deepEqual([fallback.body, fallback.place], ['Open the app to see what’s new.', null], String(broken));
  }
  await clear();
  await deliver(push('https://example.com', 'Elsewhere', {tag: {}, badge: -3, body: 'x'.repeat(5000)}));
  const [odd] = await shows('Elsewhere');
  assert.equal(odd.place, null);
  assert.ok(odd.body.length <= 200);
  assert.equal(await worker.evaluate(() => self.done.badges.length), 3);
  console.log('Passed a broken push still shows something');

  /** there, and no longer kept as asked for: the next launch would go there again (src/app/notifications.svelte.ts) */
  const arrivesAt = async (screen) => {
    await page.waitForSelector(`[data-screen=${screen}]`);
    await page.waitForFunction((key) => !localStorage.getItem(key), `${appConfig.slug}.notificationPlace.v1`);
  };
  // everything the server can say, in its own words (functions/src/push/messages.ts), from its push to the screen it is about: a
  // tap takes the open app there, once for each screen whose news that scenario has (without it the app waits for the
  // server first: test/push.js)
  const matchup = newsMessage({kind: 'playoffs', what: 'matchups', rival: 'Casey'}, false);
  for (const [message, scenario] of [
    [TEST_MESSAGE],
    [oddsChangedMessage({id: 'one', legs: [{label: 'Chiefs -3.5'}]}, 30)],
    [newsMessage({kind: 'betsRevealed'}, false), 'bettingClosed'],
    [newsMessage({kind: 'playoffs', what: 'champion'}, false)],
    [matchup, 'playoffs'],
    [resultsMessage(3, matchup, 3), 'bigWinWaiting'],
  ]) {
    const {title, body, tag, path, badge} = message;
    await clear();
    const badges = await worker.evaluate(() => self.done.badges.length);
    await deliver(payloadOf(message));
    assert.deepEqual(await shows(title), [{title, body, tag, silent: true, place: path.screen}]);
    if (badge !== undefined)
      await eventually(
        () => worker.evaluate((from) => self.done.badges.slice(from), badges),
        (list) => list.includes(badge),
        'the number on the icon',
      );
    if (!scenario) continue;
    await page.goto(`${appUrl}?scenario=${scenario}`);
    await page.waitForSelector('[data-screen=home]');
    await tap();
    // over the standings, everyone's bets turn over first (src/app/push/arrive.svelte.ts)
    await arrivesAt(path.screen === 'standings' ? 'turnover' : path.screen);
  }
  assert.deepEqual(await worker.evaluate(() => [self.done.focused, self.done.opened.length]), [3, 0]);
  console.log('Passed every message of the server, shown and followed');
  // no window to bring forward: a new one, at the app's own address
  await worker.evaluate(() => (self.done.refusesFocus = true));
  for (const [screen, address] of [
    ['result', appUrl + '?open=result'],
    ['https://example.com', appUrl],
  ]) {
    await clear();
    await deliver(push(screen, 'Open'));
    await shows('Open');
    await tap();
    assert.equal(await worker.evaluate(() => self.done.opened.at(-1)), address);
  }
  assert.equal((await shown()).length, 0, 'a tapped notification is gone');
  console.log('Passed a tap goes to a known place only');

  // offline, at that address: the cached page, and there it goes. The results watched leave the phone's list
  await deliver(push('result', 'Results'));
  await shows('Results');
  await eventually(
    () => page.evaluate(async (name) => (await (await caches.open(name)).keys()).length, appConfig.slug),
    (count) => count > 20,
    'the build is cached',
  );
  await context.setOffline(true);
  await page.goto(appUrl + '?scenario=bigWinWaiting&open=result');
  await page.waitForSelector('[data-screen=result]');
  assert.equal(new URL(page.url()).search, '?scenario=bigWinWaiting');
  await context.setOffline(false);
  await page
    .locator('#skipAll')
    .click({timeout: 5000})
    .catch(() => {});
  await eventually(shown, (list) => !list.length, 'watched: off the list');
  assert.deepEqual(page.errors, []);
  console.log('Passed offline launch at a place, and what was watched is cleared');
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  rmSync(dir, {recursive: true, force: true});
}
