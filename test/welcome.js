// Run with Playwright. The way in (src/ui/screens/Welcome.svelte): iPhone Safari is told to add the app first and can
// still sign in, another app's browser is sent to a real one, a closed or refused sign-in says so, a lost session is told
// apart from a first visit, waiting has words; a username is checked as typed and every refusal is said beside it; the
// name goes up, the practice ticket is offered once, places nothing, and leads to the odds. The first frame matches
// the launch screen.
/* global standIn -- the stand-in in the page (test/support/store.js) */
import assert from 'node:assert/strict';
import {appUrl, IPHONES, launch, newPhonePage} from './support/app.js';
import fakeFirebase from './support/firebase.js';
import fakeData, {smallHub} from './support/store.js';

const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const url = await appUrl();
const browser = await launch({webgl: false});

async function visit(query, {seed, userAgent, before} = {}) {
  const page = await newPhonePage(browser, {userAgent});
  if (seed) {
    await page.addInitScript(fakeFirebase, {});
    await page.addInitScript(fakeData, seed);
  }
  if (before) await page.addInitScript(before);
  await page.goto(url + query);
  await page.waitForFunction(() => window.T?.hub);
  return page;
}
const says = (page, selector, words) =>
  page
    .locator(selector)
    .filter({hasText: words})
    .waitFor({timeout: 8000})
    .catch(async () => assert.fail(`expected "${words}", found "${await page.locator(selector).allInnerTexts()}"`));
const step = (page, name) => page.locator(`[data-step="${name}"].welcome`).waitFor({timeout: 8000});
const done = async (page) => {
  assert.deepEqual(page.errors, []);
  await page.context().close();
};

try {
  // ---- the first frame is the launch screen's: the same flap, in the same place
  const silent = {uid: 'u9', docs: {}};
  let page = await visit('', {seed: silent, before: () => sessionStorage.setItem('standInOffline', '1')});
  await step(page, 'waiting');
  const mark = await page.locator('.welcome .mark').boundingBox();
  const {width, height} = IPHONES.pro;
  const off = [mark.x + mark.width / 2 - width / 2, mark.y + mark.height / 2 - height / 2, mark.width - 0.34 * width];
  assert.ok(
    off.every((one) => Math.abs(one) < 1),
    `the waiting mark is where brand/splash.html draws it (off by ${off})`,
  );
  await says(page, '.wait', 'Still connecting');
  await page.evaluate(() => void (T.hub.isOffline = true));
  await says(page, '.wait', 'No connection');
  await done(page);

  // ---- its words cannot be fetched: still the launch screen, which asks again by itself
  page = await newPhonePage(browser);
  await page.addInitScript(() => (globalThis.paceScaleAtLoad = 0.2));
  const isLost = page.waitForEvent('requestfailed');
  await page.route(/WelcomeSteps-[^/]+\.js/, (route) => route.abort(), {times: 1});
  await page.goto(url + '?scenario=signedOut');
  await isLost;
  await step(page, 'waiting');
  await page.locator('#signInWithGoogle').waitFor();
  await done(page);

  // ---- iPhone Safari: add first, sign in here if you like; the guide never opens by itself over it
  page = await visit('?scenario=signedOut', {userAgent: SAFARI});
  await page.locator('#addToHomeScreen').waitFor();
  await says(page, '.why', 'Add it first');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('[role=dialog]').count(), 0, 'the guide waits to be asked for');
  await page.locator('#addToHomeScreen').tap();
  await page.locator('#homeScreenGuideDone').tap();
  await says(page, '.why', 'Added it?');
  await page.locator('#signInHere').tap();
  await step(page, 'choosing');
  await done(page);

  // ---- inside another app
  page = await visit('?scenario=signedOut', {userAgent: SAFARI + ' Instagram 300.0'});
  await page.locator('#copyLink').waitFor();
  assert.equal(await page.locator('#signInWithGoogle, #signInHere').count(), 0, 'no sign-in Google would refuse');
  await done(page);

  // ---- every browser gets its own way: out of an app with no name for itself, out of Android's, from Chrome on an
  // iPhone (which can sign in), and none of it in the Home Screen app, whose name lacks Safari too
  const IPHONE_VIEW = SAFARI.replace(' Version/26.0', '').replace(' Safari/604.1', '');
  const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
  const isStandalone = () => Object.defineProperty(navigator, 'standalone', {value: true});
  const host = new URL(url).host;
  for (const [userAgent, link, hasSignIn, before] of [
    [IPHONE_VIEW, `x-safari-http://${host}/`, false],
    [ANDROID.replace('Pixel 9)', 'Pixel 9; wv)'), `intent://${host}/#Intent;scheme=http;`, false],
    [IPHONE_VIEW + ' CriOS/140.0 Safari/604.1', `x-safari-http://${host}/`, true],
    [ANDROID, null, true],
    [IPHONE_VIEW, null, true, isStandalone],
  ]) {
    page = await visit('?scenario=signedOut', {userAgent, before});
    await step(page, 'opening');
    const out = page.locator('#openInRealBrowser');
    assert.equal(await out.count(), link ? 1 : 0, `a way out only where there is somewhere to go (${userAgent})`);
    if (link) assert.ok((await out.getAttribute('href')).startsWith(link), await out.getAttribute('href'));
    assert.equal(await page.locator('#signInWithGoogle, #signInHere').count(), hasSignIn ? 1 : 0, userAgent);
    if (before) await says(page, '.why', 'The same Google account brings it back');
    // the app around the page may take no notice of the link: then it says what else to do
    if (link && !hasSignIn) {
      await out.evaluate((anchor) => anchor.addEventListener('click', (event) => event.preventDefault()));
      await out.tap();
      await says(page, '.why', 'Still here?');
      await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error('refused'))));
      await page.locator('#copyLink').tap();
      await says(page, '.why', 'Couldn’t copy it');
    }
    await done(page);
  }

  // ---- sign-in closed, refused, then the session's word for it
  page = await visit('', {seed: {uid: null}});
  await page.locator('#signInWithGoogle').tap();
  await says(page, '#signInProblem', 'wasn’t finished');
  await page.evaluate(() => void (window.popupError = 'auth/network-request-failed'));
  await page.locator('#signInWithGoogle').tap();
  await says(page, '#signInProblem', 'No connection');
  assert.ok(await page.locator('#signInWithGoogle').isEnabled(), 'it can be tried again');
  await done(page);

  // ---- a session that ended
  page = await visit('?scenario=signedOut', {
    userAgent: SAFARI,
    before: () =>
      localStorage.setItem(
        'sports-hub.firstRun.v1',
        JSON.stringify({updatedAt: 1, value: {hasBeenMember: true, hasSeenPractice: true}}),
      ),
  });
  await says(page, '.welcome h1', 'You’re signed out');
  await page.locator('#signInWithGoogle').waitFor();
  await done(page);

  // ---- the username: as typed, then every answer the server can give
  page = await visit('', {seed: {...smallHub(), uid: 'u9'}});
  await step(page, 'choosing');
  const username = page.locator('#username');
  const post = page.locator('#claimUsername');
  for (const [typed, words] of [
    ['ab', '3 to 16 letters'],
    ['big moose', 'No spaces'],
    ['moose!', 'Letters, numbers and underscores only'],
    ['a_very_long_username', '16 characters at most. This is 20'],
    ['___', 'at least one letter'],
    ['admin', 'reserved'],
    ['Big_Moose', 'That works'],
  ]) {
    await username.fill(typed);
    await says(page, '#usernameSays', words);
  }
  await username.fill('ab');
  await post.tap();
  assert.equal(await page.evaluate(() => standIn.calls.length), 0, 'an unfinished name is never sent');
  await username.fill('Big_Moose');
  for (const [code, words] of [
    ['usernameTaken', 'taken'],
    ['signUpsFull', 'full right now'],
    ['tooManyRequests', 'Wait a minute'],
  ]) {
    await page.evaluate((code) => void (standIn.answers.createProfile = () => ({throw: {details: {code}}})), code);
    await post.tap();
    await says(page, '#usernameSays', words);
  }

  // ---- it goes up, even when the session says member before the call answers
  await page.evaluate(() => {
    standIn.answers.createProfile = ({username}) => {
      standIn.set('members/u9', {id: 'u9', username, photoUrl: '', tier: 'bronze', joinedAt: Date.now()});
      standIn.set('weeks/s-w1/bankrolls/u9', {chips: 1000});
      return new Promise((answer) => setTimeout(answer, 300));
    };
  });
  await post.tap();
  await step(page, 'posted');
  assert.match(await page.locator('.welcome [role=img]').first().getAttribute('aria-label'), /^Big_Moose\. .*Rival/);
  await page.locator('.bankroll [aria-label="1000 chips"]').waitFor();

  // ---- the practice ticket: three taps, nothing sent, chips untouched
  const callsBefore = await page.evaluate(() => standIn.calls.length);
  await page.locator('#startPractice').tap();
  await page.getByRole('button', {name: 'Foxes'}).tap();
  await page.getByRole('radio', {name: '100'}).tap();
  await page.locator('#placePractice').tap();
  await page.locator('#finishPractice').waitFor({timeout: 10000});
  await says(page, '.practice .say', 'Your 100 back, plus 120');
  await page.locator('#finishPractice').tap();
  await page.locator('.welcome').waitFor({state: 'detached'});
  const after = await page.evaluate(() => ({
    calls: standIn.calls.filter((call) => call.name !== 'openGame').length,
    chips: T.hub.chips,
    picks: T.slip.picks.length,
    screen: T.navigator.current.screen,
    isOfferedAgain: T.canPractice(),
  }));
  assert.deepEqual(after, {calls: callsBefore, chips: 1000, picks: 0, screen: 'odds', isOfferedAgain: false});
  await done(page);

  // ---- inviting: the share sheet gets the message and the app's own address; without one, the clipboard; and the
  // flaps held for a friend turn over to whoever comes
  page = await visit('', {seed: smallHub()});
  await page.evaluate(() => {
    navigator.share = async (what) => void (window.shared = what);
    window.copied = [];
    navigator.clipboard.writeText = async (text) => void window.copied.push(text);
  });
  await page.locator('#inviteAFriend').tap();
  const shared = await page.evaluate(() => window.shared);
  assert.equal(shared.url, 'https://sports-hub-club.web.app/');
  assert.match(shared.text, /no money.*1,000 chips a week/);
  await page.evaluate(() => {
    navigator.share = () => Promise.reject(new DOMException('', 'AbortError'));
  });
  await page.locator('#inviteAFriend').tap();
  assert.equal(await page.evaluate(() => window.copied.length), 0, 'a closed share sheet is left alone');
  await page.evaluate(() => {
    navigator.share = () => Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await page.locator('#inviteAFriend').tap();
  await says(page, '.invite [role=status]', 'copied');
  assert.match(await page.evaluate(() => window.copied[0]), /week\. https:\/\/sports-hub-club\.web\.app\/$/);
  await page.evaluate(() =>
    standIn.set('members/u8', {id: 'u8', username: 'NewFriend', photoUrl: '', tier: 'bronze', joinedAt: Date.now()}),
  );
  await page.locator('.invite [role=img][aria-label*="NewFriend. YOUR FRIEND HERE"]').waitFor();
  await done(page);
  console.log('Passed welcome: first frame, ways in, failures, username, practice ticket, inviting');
} finally {
  await browser.close();
}
