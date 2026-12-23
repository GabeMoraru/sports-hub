// Run with Playwright. The group parlay on the phone: from a pick on the slip to one ticket, watched as others add to it,
// locked, bet from the ordinary slip and mine on canary; and what it may not give away.
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage, setAnimationSpeed} from './support/app.js';

const url = await appUrl();
const browser = await launch({webgl: false});
async function open(scenario, options) {
  const page = await newPhonePage(browser, options);
  await setAnimationSpeed(page, 10);
  await page.goto(`${url}?scenario=${scenario}`);
  await page.waitForFunction(() => window.T?.hub?.status === 'ready' && T.hub.groupParlays && T.hub.boards.mlb);
  await page.evaluate(() => T.loadEverythingLater());
  // a call answers at once, and the friends take their turns quickly
  await page.evaluate(() => void (T.pace.scale = 0.05));
  return page;
}
const lines = (page) => page.locator('.paper > li');

try {
  // ---- from the slip: started, on its own ticket, and off the slip
  let page = await open('midSeason');
  await page.evaluate(() => {
    T.toggleSelection('ncaab-duke-unc:spread', 'home');
    T.navigator.push({screen: 'slip'});
    void T.openPicks();
  });
  await page.click('#useInGroup');
  await page.getByRole('button', {name: 'Add to moose’s'}).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.paper > li')].some((li) => /You/.test(li.textContent)),
  );
  assert.equal(await page.evaluate(() => T.slip.picks.length), 0, 'the pick has left the slip');
  // moose locks it once I am on it, and the friends fill it until then: all of it by itself, on the open screen
  await page.locator('.stamp', {hasText: 'Locked'}).waitFor();
  await page.waitForFunction(() => T.hub.otherBets.some((bet) => bet.groupParlay));
  assert.ok(
    await page.evaluate(() => T.hub.otherBets.every((bet) => bet.stake === null)),
    'nobody’s stake shows before betting closes',
  );

  // ---- bet it: the ordinary slip and its limits, and then the ticket is mine
  await page.locator('#betGroup').click();
  await page.waitForFunction(() => T.slipView().isGroupParlay && T.slipView().picks.length >= 4);
  await page.evaluate(() => T.setStake(300));
  assert.match(await page.evaluate(() => T.slipView().message), /limit for one game/);
  await page.evaluate(() => T.setStake(50));
  // its prices move by themselves in the sample: agree to them as a tap would
  await page.waitForFunction(() => {
    if (T.slipView().phase === 'accepted') return true;
    if (T.slipView().needsAccept || T.slipView().phase === 'oddsChanged') T.acceptChanges();
    if (T.slipView().canPlace) void T.placeSlip();
    return false;
  });
  const bet = await page.evaluate(() => T.hub.myBets.find((one) => one.groupParlay));
  assert.equal(bet.isShared, true);
  assert.equal(bet.groupParlay.pickedBy.length, bet.legs.length);
  await page.locator('#placeBet').click();
  await page.locator('#seeGroupTicket').waitFor();
  assert.ok(await lines(page).locator('.canary').count(), 'canary once it is mine');
  assert.deepEqual(page.errors, []);
  await page.close();

  // ---- a pick taken off the slip makes it an ordinary parlay, which shares nothing by itself
  page = await open('groupParlayLocked');
  await page.evaluate(() => void (T.pace.scale = 1000));
  const link = await page.evaluate(() => {
    const [parlay] = T.hub.groupParlays;
    T.takeGroupParlay({...parlay, legs: parlay.legs.filter((leg) => !leg.prop)});
    const before = T.slipView().isGroupParlay;
    T.removePick(T.slip.picks[0].key);
    return [before, T.slipView().isGroupParlay, T.slip.isShared];
  });
  assert.deepEqual(link, [true, false, false]);
  await page.close();

  // ---- the others' news of the same ticket waits until I have seen mine, then it is told once, by name
  page = await open('groupParlayWon');
  await page.evaluate(() => void (T.pace.scale = 1000));
  const news = () => page.evaluate(() => T.shownFeed().filter((item) => /group parlay/.test(item.text)).length);
  assert.equal(await news(), 0, 'nothing gives my result away');
  assert.equal(
    await page.evaluate(() => T.shownOtherBets().some((bet) => bet.groupParlay)),
    false,
    'nor a member’s page',
  );
  // in the next week, whose store holds nobody's old bets, the news of it still waits
  const later = await page.evaluate(() => {
    const {week, otherBets} = T.hub;
    Object.assign(T.hub, {week: {...week, id: 'later'}, otherBets: []});
    const {length} = T.shownFeed().filter((item) => /group parlay/.test(item.text));
    Object.assign(T.hub, {week, otherBets});
    return length;
  });
  assert.equal(later, 0);
  await page.evaluate(() => T.unseenResults().forEach((one) => T.markSeen(one.id)));
  assert.equal(await news(), 3);
  await page.waitForFunction(() => /You, \w+ and \w+\s+hit/.test(document.querySelector('.item.win')?.textContent));
  assert.equal(await page.locator('.item.win', {hasText: 'Group parlay'}).count(), 1);
  await page.close();

  // ---- reduced motion: the end state at once
  page = await open('groupParlayMine', {reducedMotion: 'reduce'});
  await page.evaluate(() => {
    T.pace.scale = 1000;
    T.navigator.push({screen: 'groupParlay', groupParlayId: T.hub.groupParlays[0].id});
  });
  await page.locator('#lockGroup').waitFor();
  await page.evaluate(() => {
    T.hub.groupParlays = T.hub.groupParlays.map((one) => ({...one, lockedAt: Date.now()}));
  });
  await page.locator('.stamp').waitFor();
  assert.equal(await page.locator('.copy').count(), 0);
  await page.close();
  console.log('Passed group parlay: built, watched, locked, bet and told');
} finally {
  await browser.close();
}
