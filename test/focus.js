// Run with Playwright. Getting around without looking or without a finger: every screen has one spoken heading, the focus
// follows a change of screen and comes back with it, the slip keeps it while a bet is sent, and tabs work by the arrows.
import assert from 'node:assert/strict';
import open, {launch, newPhonePage} from './support/app.js';

const browser = await launch({webgl: false});
const failures = [];
async function check(what, run) {
  const page = await newPhonePage(browser);
  page.setDefaultTimeout(8000);
  await open(page);
  try {
    await run(page);
    assert.deepEqual(page.errors, []);
  } catch (error) {
    failures.push(what + ': ' + error.message);
  }
  await page.context().close();
}
const focused = (page) =>
  page.evaluate(() => {
    const {localName, id, textContent} = document.activeElement;
    return localName + (id ? '#' + id : '') + ' ' + textContent.trim().slice(0, 30);
  });
const settle = (page) => page.waitForFunction(() => !('navigation' in document.documentElement.dataset));
/** waits for the focus to stand on what `selector` finds */
const focusOn = (page, selector) =>
  page
    .waitForFunction((wanted) => document.activeElement.matches(wanted), selector)
    .catch(async () => assert.fail(`the focus is on ${await focused(page)}, not on ${selector}`));

try {
  await check('one h1 a screen, and it takes the focus', async (page) => {
    const routes = await page.evaluate(() => [
      {screen: 'game', gameId: T.hub.boards.nfl.games[0].id},
      {screen: 'slip'},
      {screen: 'result'},
      {screen: 'member', memberId: T.hub.members.find((one) => one.id !== T.hub.memberId).id},
      {screen: 'bracket'},
      {screen: 'allIn', betId: T.hub.myBets[0].id},
    ]);
    for (const route of routes) {
      await page.evaluate((to) => void T.navigator.push(to), route);
      await page.locator(`[data-screen="${route.screen}"]`).waitFor();
      await settle(page);
      const headings = await page.locator('h1').allTextContents();
      assert.equal(headings.length, 1, `${route.screen} has the h1s ${JSON.stringify(headings)}`);
      await focusOn(page, `[data-screen="${route.screen}"] h1`);
      const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
      assert.equal(outline, 'none', 'a heading shows no ring');
      await page.evaluate(() => T.navigator.pop());
      await page.locator('[data-screen="home"]').waitFor();
      await settle(page);
    }
  });
  await check('back gives the focus to what opened the screen', async (page) => {
    await page.locator('.foot button', {hasText: 'Bets'}).first().tap();
    await page.locator('[data-screen="bets"]').waitFor();
    await settle(page);
    // the tab that was tapped is still there: the focus stays on it
    assert.match(await focused(page), /^button/);
    await page.evaluate(() => T.openTab('odds'));
    await page.locator('[data-screen="odds"]').waitFor();
    await settle(page);
    const opener = page.locator('[data-screen="odds"] .board button:not([disabled])', {hasText: /[A-Z]{2,}/}).first();
    const words = await opener.evaluate((button) => button.getAttribute('aria-label') ?? button.textContent.trim());
    await opener.focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-screen="game"]').waitFor();
    await settle(page);
    await focusOn(page, '[data-screen="game"] h1');
    await page.keyboard.press('Escape');
    await page.locator('[data-screen="odds"]').waitFor();
    await settle(page);
    await focusOn(page, '[data-screen="odds"] .board button');
    const back = await page.evaluate(
      () => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent.trim(),
    );
    assert.equal(back, words);
  });
  await check('two quick backs never leave the first screen', async (page) => {
    await page.evaluate(() => void T.navigator.push({screen: 'slip'}));
    await page.locator('[data-screen="slip"]').waitFor();
    await settle(page);
    await page.evaluate(() => (T.navigator.pop(), T.navigator.pop()));
    await page.locator('[data-screen="home"]').waitFor();
    assert.equal(await page.evaluate(() => T.navigator.depth), 1);
  });
  await check('a sheet gives the focus back to a button that never had it', async (page) => {
    await page.evaluate(() => T.openTab('profile'));
    await page.locator('#openSettings').waitFor();
    await settle(page);
    await page.evaluate(() => {
      // as on an iPhone: a tap focuses no button, and the haptic is a click on a hidden switch
      Object.defineProperty(navigator, 'vibrate', {value: undefined});
      document.querySelector('#openSettings').click();
      T.haptic();
    });
    await page.locator('#closeSheet').waitFor();
    await page.evaluate(() => T.sheets.open.at(-1).close());
    await focusOn(page, '#openSettings');
  });
  await check('a typed stake outlives a sheet that is flicked away', async (page) => {
    await page.evaluate(() => {
      const market = T.hub.boards.nfl.markets.find(
        (one) => one.status === 'open' && T.gameById(one.gameId).state === 'scheduled',
      );
      T.toggleSelection(market.id, market.selections[0].side);
      void T.openExactStake();
    });
    await page.locator('#exactStake').pressSequentially('75');
    await page.evaluate(() => T.sheets.open.at(-1).close());
    assert.equal(await page.evaluate(() => T.slip.stake), 75);
  });
  await check('the Place button keeps the focus while the bet is sent', async (page) => {
    await page.evaluate(() => {
      const market = T.hub.boards.nfl.markets.find(
        (one) => one.kind === 'moneyline' && one.status === 'open' && T.gameById(one.gameId).state === 'scheduled',
      );
      T.toggleSelection(market.id, 'home');
      T.setStake(25);
      T.pace.scale = 1;
      T.navigator.push({screen: 'slip'});
    });
    await page.locator('#placeBet').waitFor();
    await settle(page);
    await page.locator('#placeBet').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => T.slipView().phase === 'placing');
    await page.locator('#placeBet', {hasText: 'Sending your bet…'}).waitFor();
    assert.equal(await page.locator('#placeBet').getAttribute('aria-disabled'), 'true');
    await focusOn(page, '#placeBet');
    await page.waitForFunction(() => T.slipView().phase === 'accepted');
    await focusOn(page, '#placeBet:not([aria-disabled])');
  });
  await check('tabs: one stop, moved between by the arrows', async (page) => {
    await page.evaluate(() => T.openTab('odds'));
    const tabs = page.locator('[data-screen="odds"] [role=tab]');
    await tabs.first().waitFor();
    await settle(page);
    assert.equal(await page.locator('[role=tab][tabindex="0"]').count(), 1);
    await page.locator('[role=tab][tabindex="0"]').focus();
    const open = () =>
      page.evaluate(() => {
        const tab = document.querySelector('[role=tab][aria-selected=true]');
        const panel = document.getElementById(tab.getAttribute('aria-controls'));
        return {
          index: [...tab.parentElement.children].indexOf(tab),
          isFocused: tab === document.activeElement,
          isLinked: panel?.role === 'tabpanel' && panel.getAttribute('aria-labelledby') === tab.id,
        };
      });
    const last = (await tabs.count()) - 1;
    for (const [key, index] of [
      ['ArrowRight', 1],
      ['ArrowLeft', 0],
      ['ArrowLeft', last],
      ['ArrowRight', 0],
      ['End', last],
      ['Home', 0],
    ]) {
      await page.keyboard.press(key);
      assert.deepEqual(await open(), {index, isFocused: true, isLinked: true}, key);
    }
    for (const tab of ['bets', 'standings']) {
      await page.evaluate((name) => T.openTab(name), tab);
      await page.locator(`[data-screen="${tab}"] [role=tab]`).first().waitFor();
      await settle(page);
      assert.ok((await open()).isLinked, tab + ': the open tab names its panel');
    }
  });
  assert.deepEqual(failures, []);
  console.log('Passed focus: headings, a change of screen, sending a bet, tabs');
} finally {
  await browser.close();
}
