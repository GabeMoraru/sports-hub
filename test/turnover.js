// Run with Playwright. The turnover: Home offers it once betting has closed, never before my own results and never saying
// how anyone stands; it plays once by itself, ends on the way to the home stretch, and the table does not turn its flaps
// again after it; whoever goes to the table first still gets both. Without WebGL or motion the same facts are read.
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage} from './support/app.js';

const browser = await launch();
async function openWeek(scenario, {pace = 0.05, reducedMotion} = {}) {
  const page = await newPhonePage(browser, {reducedMotion});
  await page.addInitScript((scale) => (globalThis.paceScaleAtLoad = scale), pace);
  await page.goto(`${await appUrl()}?scenario=${scenario}`);
  await page.waitForFunction(() => window.T?.hub?.otherBets && T.hub.myBets && T.hub.standings && T.hub.members);
  await page.evaluate(() => {
    T.sampleHold.isHeld = true;
    T.unseenResults().forEach((bet) => T.markSeen(bet.id));
  });
  return page;
}
const done = async (page) => {
  assert.deepEqual(page.errors, []);
  await page.context().close();
};
const screens = (page) => page.evaluate(() => T.navigator.stack.map(({screen}) => screen).join(' '));

try {
  let page = await openWeek('turnover');
  /** what Home says of the week: what my place is in, and my rival's profit */
  const told = () => page.evaluate(() => [T.myPlace().in, T.rivalBoard().rivals[0].profit]);
  assert.deepEqual(await told(), ['season', null], 'Home does not get ahead of it');
  // nor does a member's page, the feed or a game: nobody else's chips before they have turned over
  const chipsShown = () =>
    page.evaluate(() => ({
      stakes: T.shownOtherBets().filter(({stake, payout, isAllIn}) => stake !== null || payout !== null || isAllIn)
        .length,
      news: T.feedUntold().filter(({id}) => id.startsWith('late:')).length,
    }));
  await page.evaluate(() => {
    const {id: memberId} = T.hub.members.find(({username}) => username === 'moose');
    const news = ['allIn', 'bust', 'weeklyWinner', 'rankChange'].map((kind) => ({
      ...{id: 'late:' + kind, kind, memberId, betId: null, text: 'is news', at: Date.now(), reactions: {}},
    }));
    T.hub.feed = [...news, ...T.hub.feed];
    T.navigator.push({screen: 'member', memberId});
  });
  await page.locator('#screen-member .bankroll').waitFor();
  assert.equal((await page.locator('#screen-member .bankroll').innerText()).trim(), '', 'no bankroll');
  assert.doesNotMatch((await page.locator('#screen-member .money').allInnerTexts()).join(), /\d|All In/);
  assert.deepEqual(await chipsShown(), {stakes: 0, news: 0});
  await page.evaluate(() => T.navigator.pop());
  await page.locator('#screen-home').waitFor();
  // while the bankrolls are still on their way nothing says they are out, and no show starts on half of the stakes
  assert.deepEqual(
    await page.evaluate(() => {
      const {bankrolls, otherBets} = T.hub;
      T.hub.bankrolls = {};
      const areOut = T.areEveryonesProfitsOut();
      T.hub.bankrolls = bankrolls;
      T.hub.otherBets = otherBets.map((bet) => ({...bet, stake: null}));
      const isOffered = T.isTurnoverWaiting();
      T.hub.otherBets = otherBets;
      return [areOut, isOffered];
    }),
    [false, false],
  );
  await page.click('#seeTurnover');
  await page.locator('#leaveTurnover').waitFor({timeout: 30000});
  assert.equal(await page.evaluate(() => T.areBankrollsWaiting()), false, 'the table need not turn over again');
  const shown = await chipsShown();
  assert.ok(shown.stakes > 0 && shown.news === 4, 'and now everything about their chips is there');
  await page.click('#leaveTurnover');
  await page.locator('#screen-stretch').waitFor();
  assert.equal(await screens(page), 'home stretch', 'back leads home, not into the show');
  await page.evaluate(() => T.openTab('home'));
  await page.locator('#openStretch').waitFor();
  assert.equal(await page.locator('#seeTurnover').count(), 0, 'offered once');
  // and again when asked, from the table
  await page.evaluate(() => T.openTab('standings'));
  await page.click('#openTurnover');
  await page.locator('#skipTurnover, #leaveTurnover').first().waitFor();
  await done(page);

  // ended early by a keyboard: the focus goes on to what comes next
  page = await openWeek('turnover');
  await page.click('#seeTurnover');
  await page.locator('#skipTurnover').press('Enter');
  await page.waitForFunction(() => document.activeElement.id === 'leaveTurnover');
  await done(page);

  // nothing but bets called off: there is nothing to turn over, and nothing breaks
  page = await openWeek('turnoverQuiet');
  await page.evaluate(() => {
    const off = (bet) => ({...bet, status: 'void'});
    Object.assign(T.hub, {otherBets: T.hub.otherBets.map(off), myBets: T.hub.myBets.map(off)});
    T.navigator.push({screen: 'turnover'});
  });
  await page.getByText('Nothing to turn over yet').waitFor();
  assert.equal(await page.evaluate(() => T.isTurnoverWaiting()), false);
  await done(page);

  // left before anything has turned: it still waits. The table first: its own small reveal, and the show after it
  page = await openWeek('turnover', {pace: 500});
  await page.click('#seeTurnover');
  await page.locator('#closeTurnover').click();
  await page.locator('#seeTurnover').waitFor();
  await page.evaluate(() => ((T.pace.scale = 0.05), T.openTab('standings')));
  await page.waitForFunction(() => !T.areBankrollsWaiting());
  await page.evaluate(() => T.openTab('home'));
  await page.locator('#seeTurnover').waitFor();
  // a result of mine that has just come in is seen first, on Home and in the show itself
  await page.evaluate(() => {
    const won = T.hub.myBets.find((bet) => bet.status === 'won');
    T.hub.myBets = [{...won, id: 'just-in', settledAt: Date.now()}, ...T.hub.myBets];
  });
  await page.locator('#seeResults').waitFor();
  assert.equal(await page.locator('#seeTurnover').count(), 0);
  await page.evaluate(() => T.navigator.push({screen: 'turnover'}));
  await page.getByText('Your results come first').waitFor();
  await done(page);

  // read instead of watched, in a week with nothing shared, no split and no All In
  page = await openWeek('turnoverQuiet', {reducedMotion: 'reduce'});
  await page.click('#seeTurnover');
  await page.locator('#leaveTurnover').waitFor();
  assert.equal(await page.locator('#screen-turnover canvas').count(), 0);
  const read = await page.locator('#screen-turnover h2').allInnerTexts();
  assert.equal(read[0], '4 bets, face up');
  assert.equal(read.length, 1 + Number(await page.evaluate(() => T.weekRows().some(({place}) => place !== null))));
  await done(page);
  console.log('Passed the turnover');
} finally {
  await browser.close();
}
