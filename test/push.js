// Run with Playwright. Notifications as the app handles them (src/app/push/, src/kit/push.ts): turned on from the line after
// a bet or from Settings, over a made-up phone (the sample's, and a stand-in for the browser's own push) and a made-up
// server; every refusal in words; the address renewed at launch and ended with the account; and where a tap leads: cold, over
// an open app, signed out, too late. The service worker itself: push-worker.js.
/* global standIn, phone -- the stand-ins in the page */
import assert from 'node:assert/strict';
import appConfig from '../app.config.ts';
import {pathFromAddress} from '../src/model/push.ts';
import {appUrl, launch, newPhonePage, waitForStillness} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import fakeData, {smallHub} from './support/store.js';

const url = await appUrl();
const browser = await launch({webgl: false});
const until = (page, predicate, argument) => page.waitForFunction(predicate, argument, {timeout: 15000});
const state = (page) => page.evaluate(() => T.notificationsState());
const reaches = (page, wanted) => until(page, (one) => T.notificationsState() === one, wanted);
const screen = (page) => page.evaluate(() => T.navigator.stack.map((route) => route.screen).join(' '));
const KEY = 'BAECAwQ',
  OTHER_KEY = 'BAUGBwg';

/** the browser's push and its question, kept across reloads. phone.answer: what the person says */
function fakePhone(seed) {
  const read = () => JSON.parse(sessionStorage.getItem('phone') ?? 'null') ?? {permission: 'default', made: 0, ...seed};
  const change = (changes) => sessionStorage.setItem('phone', JSON.stringify({...read(), ...changes}));
  window.phone = {answer: 'granted', read, change};
  const subscription = () => {
    const {address, key} = read();
    if (!address) return null;
    return {
      expirationTime: null,
      options: {applicationServerKey: Uint8Array.from(key).buffer},
      toJSON: () => ({endpoint: address, keys: {p256dh: 'p', auth: 'a'}}),
      unsubscribe: async () => (change({address: null}), true),
    };
  };
  const pushManager = {
    getSubscription: async () => subscription(),
    async subscribe({applicationServerKey, userVisibleOnly}) {
      if (!userVisibleOnly || read().permission !== 'granted') throw new Error('NotAllowedError');
      const made = read().made + 1;
      change({address: 'https://push.example/' + made, key: [...applicationServerKey], made});
      return subscription();
    },
  };
  const registration = {pushManager, active: {postMessage: (message) => (window.toldWorker ??= []).push(message)}};
  Object.defineProperty(navigator.serviceWorker, 'ready', {value: Promise.resolve(registration)});
  navigator.serviceWorker.getRegistration = async () => registration;
  Object.defineProperty(Notification, 'permission', {get: () => read().permission});
  Notification.requestPermission = async () => {
    window.askedInTap = navigator.userActivation.isActive;
    change({permission: window.phone.answer});
    return window.phone.answer;
  };
  navigator.setAppBadge = async (count) => void (window.badge = count);
  navigator.clearAppBadge = async () => void (window.badge = 0);
}
async function openHub({query = '', uid = 'u1', phone = {}, key = KEY, docs = {}, withAccount = false} = {}) {
  const page = await newPhonePage(browser);
  await page.addInitScript(fakePhone, phone);
  const hub = smallHub(Date.now(), uid ?? 'u1');
  await page.addInitScript(fakeData, {
    ...hub,
    uid,
    docs: {...hub.docs, ...(key && {'config/push': {publicKey: key}}), ...docs},
  });
  if (withAccount) await page.addInitScript(fakeFirebase, {uid});
  await page.goto(url + query);
  await until(page, () => window.T?.hub && T.notifications.support);
  return page;
}
const calls = (page, name) =>
  page.evaluate((wanted) => standIn.calls.filter((one) => one.name === wanted).map((one) => one.input), name);
const refuse = (page, name, code) =>
  page.evaluate(
    ([call, said]) => void (standIn.answers[call] = () => ({throw: {code: 'functions/' + said}})),
    [name, code],
  );
const problem = (page) => page.locator('[role=dialog] .problem').innerText();
async function openSheet(page) {
  await page.evaluate(() => void T.openNotifications());
  await page.locator('[role=dialog] .page').waitFor();
  await waitForStillness(page);
}
const reopen = async (page) => {
  await page.reload();
  await until(page, () => window.T?.hub && T.notifications.support);
};
const done = async (page, what) => {
  assert.deepEqual(page.errors, [], what);
  await page.context().close();
  console.log('Passed ' + what);
};

try {
  for (const place of appConfig.notificationPlaces) assert.equal(pathFromAddress('?open=' + place)?.screen, place);
  for (const value of ['nowhere', 'https://example.com', '', 'constructor'])
    assert.equal(pathFromAddress('?open=' + encodeURIComponent(value)), null, value);

  // ---- turning them on, choosing, testing, renewing
  let page = await openHub();
  await reaches(page, 'off');
  assert.equal(await page.evaluate(() => window.askedInTap), undefined, 'nothing is asked at launch');
  await openSheet(page);
  await page.locator('#turnOnNotifications').tap();
  await reaches(page, 'on');
  assert.equal(await page.evaluate(() => window.askedInTap), true, 'the phone asks inside the tap');
  const [device] = await calls(page, 'savePushDevice');
  assert.deepEqual(Object.keys(device).sort(), ['choices', 'deviceId', 'endpoint', 'keys', 'timeZone']);
  assert.ok(Object.values(device.choices).every(Boolean) && device.timeZone, JSON.stringify(device));
  await page.locator('#push-playoffs').tap();
  await until(page, () => standIn.calls.filter((one) => one.name === 'savePushDevice').length === 2);
  assert.equal((await calls(page, 'savePushDevice'))[1].choices.playoffs, false);
  await refuse(page, 'savePushDevice', 'failed-precondition');
  await page.locator('#push-results').tap();
  await page.locator('[role=dialog] .problem').waitFor();
  assert.match(await problem(page), /Couldn’t save that\. Sports Hub isn’t sending notifications right now/);
  assert.equal(await page.locator('#push-results').getAttribute('aria-checked'), 'true', 'a refused change goes back');
  await page.evaluate(() => delete standIn.answers.savePushDevice);

  await page.locator('#sendTestNotification').tap();
  await page.getByText('Sent. It should show in a few seconds.').waitFor();
  assert.deepEqual(await calls(page, 'sendTestPush'), [{deviceId: device.deviceId}]);
  for (const [code, words] of [
    ['failed-precondition', /isn’t sending notifications right now/],
    ['unavailable', /service that delivers notifications didn’t answer/],
    ['not-found', /isn’t signed up any more\. Turn notifications off and on again/],
  ]) {
    await refuse(page, 'sendTestPush', code);
    await page.locator('#sendTestNotification').tap();
    await until(page, () => T.notifications.test === 'idle' && T.notifications.problem);
    assert.match(await page.evaluate(() => T.notifications.problem), words);
  }
  assert.equal(await page.evaluate(() => phone.read().made), 2, 'an address nobody knows any more is replaced once');
  await page.locator('#turnOffNotifications').tap();
  await reaches(page, 'off');
  await until(page, () => standIn.calls.some((one) => one.name === 'removePushDevice'));
  assert.equal(await page.evaluate(() => phone.read().address), null);
  await page.locator('#turnOnNotifications').tap();
  await reaches(page, 'on');
  await done(page, 'turned on, chosen, tested and turned off, every refusal in words');

  // ---- each launch renews: the same address, a lapsed one, another key
  page = await openHub();
  await reaches(page, 'off');
  await openSheet(page);
  await page.locator('#turnOnNotifications').tap();
  await reaches(page, 'on');
  const savedAtLaunch = async () => {
    await reopen(page);
    await until(page, () => standIn.calls.some((one) => one.name === 'savePushDevice'));
    return (await calls(page, 'savePushDevice'))[0];
  };
  const first = await savedAtLaunch();
  assert.equal(first.endpoint, 'https://push.example/1');
  await page.evaluate(() => phone.change({address: null}));
  const second = await savedAtLaunch();
  assert.deepEqual(
    [second.endpoint, second.deviceId],
    ['https://push.example/2', first.deviceId],
    'lapsed: a new address',
  );
  await page.addInitScript((key) => standIn.set('config/push', {publicKey: key}), OTHER_KEY);
  assert.equal((await savedAtLaunch()).endpoint, 'https://push.example/3', 'another key: a new address');
  // turned off in the phone's settings, and on again
  const comeBack = (permission) =>
    page.evaluate((now) => {
      phone.change({permission: now});
      document.dispatchEvent(new Event('visibilitychange'));
    }, permission);
  await comeBack('denied');
  assert.equal(await state(page), 'blocked');
  await comeBack('granted');
  assert.equal(await state(page), 'on');
  await done(page, 'renewed at each launch');

  // ---- a no, a question closed, and a server that sends none
  page = await openHub();
  await reaches(page, 'off');
  await openSheet(page);
  await page.evaluate(() => (phone.answer = 'default'));
  await page.locator('#turnOnNotifications').tap();
  await page.getByText('You closed the question. Try again when you’re ready.').waitFor();
  await page.evaluate(() => (phone.answer = 'denied'));
  await page.locator('#turnOnNotifications').tap();
  await reaches(page, 'blocked');
  await page.getByText('Allow notifications for this site there').waitFor();
  assert.deepEqual(await calls(page, 'savePushDevice'), []);
  await done(page, 'a no is a no');
  page = await openHub({key: null});
  await reaches(page, 'notYet');
  await page.evaluate(() => void T.openSettings());
  await page.locator('#inviteFromSettings').waitFor();
  assert.equal(await page.locator('#openNotifications').count(), 0, 'not offered before the server sends');
  await done(page, 'a server that sends none');

  // ---- the account leaves: nothing of theirs arrives here again
  page = await openHub({withAccount: true});
  await reaches(page, 'off');
  await openSheet(page);
  await page.locator('#turnOnNotifications').tap();
  await reaches(page, 'on');
  await until(page, () => T.account.signedIn);
  await page.evaluate(() => {
    const call = window.dataStandIn.call;
    window.dataStandIn.call = (name, input) => (sessionStorage.setItem('last call', name), call(name, input));
  });
  await Promise.all([page.waitForEvent('load'), page.evaluate(() => void T.signOut())]);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('last call')), 'removePushDevice');
  assert.equal(await page.evaluate(() => phone.read().address), null, 'signed out: the address is ended');
  await done(page, 'signing out ends them');
  for (const uid of ['u7', null]) {
    // an address left by someone whose session ended without a sign-out
    const theirs = {permission: 'granted', address: 'https://push.example/theirs', key: [4, 1, 2, 3, 4]};
    page = await openHub({uid, phone: theirs});
    await until(page, () => phone.read().address === null);
    assert.deepEqual(await calls(page, 'savePushDevice'), []);
    await done(page, uid ? 'another member does not inherit them' : 'nobody signed in: ended');
  }

  // ---- the line after a bet: once
  page = await newPhonePage(browser);
  const openSample = async (query = '') => {
    await page.goto(url + query);
    await until(page, () => window.T?.hub?.boards?.nfl && T.hub.myBets && T.notifications.support);
    await page.evaluate(() => (T.pace.scale = 0.2));
  };
  const placeBet = async () => {
    await page.evaluate(() => {
      T.clearSlip();
      const {games, markets} = T.hub.boards.nfl;
      const isBet = ({id}) => T.hub.myBets.some((bet) => bet.legs.some((leg) => leg.gameId === id));
      const game = games.find((one) => one.state === 'scheduled' && !isBet(one));
      T.toggleSelection(markets.find((one) => one.gameId === game.id && one.kind === 'spread').id, 'home');
      T.setStake(25);
      T.navigator.resetTo({screen: 'home'}, {screen: 'slip'});
    });
    await page.locator('#placeBet').tap();
    await until(page, () => T.slipView().phase === 'accepted');
  };
  await openSample();
  await placeBet();
  await page.getByText('Know when your results are in.').waitFor();
  await page.locator('#offerNotifications').tap();
  await page.locator('#turnOnNotifications').tap();
  await reaches(page, 'on');
  await page.locator('#closeSheet').tap();
  await page.getByText('Notifications are on.', {exact: true}).waitFor();
  await done(page, 'offered after a bet, explained, turned on (sample)');
  page = await newPhonePage(browser);
  await openSample();
  await placeBet();
  await page.getByRole('button', {name: 'Dismiss'}).tap();
  await page.locator('#offerNotifications').waitFor({state: 'detached'});
  await openSample();
  await placeBet();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#offerNotifications').count(), 0, 'never again after a no');
  await done(page, 'dismissed for good');
  page = await newPhonePage(browser);
  await openSample('?scenario=bigWinWaiting');
  await placeBet();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#offerNotifications').count(), 0, 'not over results that wait');
  await page.evaluate(() => T.unseenResults().forEach((bet) => T.markSeen(bet.id)));
  await page.locator('#offerNotifications').waitFor();
  await done(page, 'never over results that wait');

  // ---- where a tap leads. Cold, then again after a reload: the address is spent
  const arrive = async (query) => {
    page = await newPhonePage(browser);
    await openSample(query);
  };
  const isAt = (stack) =>
    until(page, (one) => T.navigator.stack.map((route) => route.screen).join(' ') === one, stack).catch(async () =>
      assert.equal(await screen(page), stack),
    );
  await arrive('?scenario=bigWinWaiting&open=result');
  assert.equal(new URL(page.url()).search, '?scenario=bigWinWaiting', 'the place leaves the address at once');
  await isAt('home result');
  await reopen(page);
  await page.waitForTimeout(300);
  assert.equal(await screen(page), 'home', 'a reload does not go there again');
  await done(page, 'cold start on the results');

  await arrive('?scenario=playoffs&open=bracket');
  await isAt('home standings bracket');
  await done(page, 'the bracket');
  await arrive('?scenario=bettingClosed&open=standings');
  await isAt('home standings turnover');
  assert.equal(await page.evaluate(() => T.notifications.note), null);
  await done(page, 'everyone’s bets');
  await arrive('?open=' + encodeURIComponent('https://example.com'));
  await page.waitForTimeout(200);
  assert.deepEqual([await screen(page), new URL(page.url()).search], ['home', '']);
  assert.deepEqual(page.errors, []);
  await page.context().close();
  console.log('Passed an unknown place opens the app as always');

  // too late: said kindly, on the tab, until it is left
  await arrive('');
  await page.evaluate(() => {
    T.sampleHold.isHeld = true;
    T.hub.myBets = T.hub.myBets.filter((bet) => bet.status !== 'pending' && !bet.offer);
    T.askForPlace('bets');
  });
  await page.getByText('Those new odds are no longer on offer.').waitFor();
  assert.equal(await screen(page), 'home bets');
  await page.locator('#tab-standings').tap();
  await isAt('home standings');
  assert.equal(await page.evaluate(() => T.notifications.note), null);
  await page.evaluate(() => (T.unseenResults().forEach((bet) => T.markSeen(bet.id)), T.askForPlace('result')));
  await page.getByText('You’ve already watched these results.').waitFor();
  await page.evaluate(() => T.askForPlace('standings'));
  await page.getByText('That week is over. This is the new one.').waitFor();
  // an offer still standing: the held bet and its answer, whatever tab was open
  await page.locator('#tab-bets').tap();
  await page.getByRole('tab', {name: 'Settled'}).tap();
  await page.evaluate(() => {
    const held = T.hub.myBets.find((bet) => bet.status === 'open');
    const legs = held.legs.map((leg) => ({line: leg.line, price: -118}));
    Object.assign(held, {status: 'oddsChanged', offeredPrice: -118, offer: {legs, expiresAt: Date.now() + 20000}});
    T.askForPlace('bets');
  });
  await page.getByRole('button', {name: 'Accept -118'}).waitFor();
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => T.notifications.note), null);
  await done(page, 'too late is said, in time is shown');

  // over an open app: a page loaded anew (an iPhone) takes the slip and the screens up again; so does a message
  await arrive('?scenario=bigWinWaiting');
  const fillSlip = () =>
    page.evaluate(() => {
      // a game to come that I have no bet on
      const {games, markets} = T.hub.boards.nfl;
      const isBet = ({id}) => T.hub.myBets.some((bet) => bet.legs.some((leg) => leg.gameId === id));
      const game = games.find((one) => one.state === 'scheduled' && !isBet(one));
      const market = markets.find((one) => one.gameId === game.id && one.kind === 'spread');
      T.navigator.resetTo({screen: 'home'}, {screen: 'odds'}, {screen: 'slip'});
      T.toggleSelection(market.id, 'home');
      T.setStake(75);
      void T.openPicks();
      return market.id;
    });
  const marketId = await fillSlip();
  await openSample('?scenario=bigWinWaiting&open=result');
  await isAt('home odds slip result');
  const slip = () => page.evaluate(() => [T.slip.picks.map((pick) => pick.marketId).join(), T.slip.stake]);
  assert.deepEqual(await slip(), [marketId, 75], 'the slip is as it was left');
  await page.evaluate(() => (T.unseenResults().forEach((bet) => T.markSeen(bet.id)), T.navigator.pop()));
  await isAt('home odds slip');
  assert.deepEqual(page.errors, []);
  await page.context().close();
  await arrive('?scenario=bigWinWaiting');
  await fillSlip();
  await page.evaluate(() =>
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data: {openPlace: 'result'}})),
  );
  await isAt('home odds slip result');
  await until(page, () => !T.sheets.open.length);
  assert.equal((await slip())[1], 75);
  await done(page, 'an open app keeps its slip');

  // a bet still in the air as the page is loaded anew keeps its request, so it can never be placed twice
  await arrive('');
  await fillSlip();
  const requestId = await page.evaluate(() => {
    T.pace.scale = 1000;
    void T.placeSlip();
    return Object.values(T.slipToKeep().awaited)[0];
  });
  assert.ok(requestId, 'a bet is on its way');
  await openSample('?open=standings');
  await isAt('home standings');
  assert.equal(await page.evaluate(() => Object.values(T.slipToKeep().awaited)[0]), requestId);
  assert.equal(await page.evaluate(() => T.slip.tickets.length), 0);
  await done(page, 'a bet in the air keeps its request');

  // signed out: after the sign-in
  page = await openHub({uid: null, query: '?open=standings'});
  await page.locator('#signInWithGoogle').waitFor();
  assert.equal(await screen(page), 'home');
  const hub = smallHub();
  const closed = {...hub.docs['weeks/s-w1'], status: 'closed'};
  await page.addInitScript(fakeData, {...hub, docs: {...hub.docs, 'weeks/s-w1': closed}});
  await reopen(page);
  await isAt('home standings');
  await done(page, 'signed out: goes there after signing in');

  // the number on the icon follows what is still to watch, also when the phone set it by itself
  page = await openHub();
  await page.evaluate(() => (window.badge = 3));
  await until(page, () => window.badge === 0);
  await until(page, () => window.toldWorker?.some((told) => told.closeNotifications?.includes('result')));
  await done(page, 'the icon’s number comes off');
} finally {
  await browser.close();
}
