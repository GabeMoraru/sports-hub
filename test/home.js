// Run with Playwright. Home and Results as they are used: results are shown once, in order, and never again; skipping
// loses none of them; ten work like one; a reaction and a tail from the feed do what they say.
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage, setAnimationSpeed} from './support/app.js';

const browser = await launch({webgl: false});
/** the sample's `scenario` in a fresh page; `run` gets the page once its data is in */
async function scenario(name, run, reducedMotion) {
  const page = await newPhonePage(browser, {reducedMotion});
  await setAnimationSpeed(page, 10);
  await page.goto(`${await appUrl()}?scenario=${name}`);
  await page.waitForFunction(() => window.T?.hub?.myBets && T.hub.feed && T.hub.standings);
  await run(page);
  assert.deepEqual(page.errors, [], name);
  await page.context().close();
}
const waiting = (page) => page.evaluate(() => T.unseenResults().length);
const buttonSays = (page, words) =>
  page.waitForFunction((text) => document.querySelector('#advanceResult')?.textContent.trim() === text, words);

try {
  await scenario('bigWinWaiting', async (page) => {
    await page.click('#seeResults');
    // left alone, a loss plays to its end by itself and says why
    await buttonSays(page, 'Next result');
    assert.match(await page.locator('.reason').innerText(), /9 runs, and you needed 7 or fewer/);
    assert.equal(await waiting(page), 2, 'only what has been shown is seen');
    await page.click('#advanceResult');
    // a tap anywhere ends the one that is playing
    await page.locator('.papers').click();
    await buttonSays(page, 'Next result');
    await page.click('#advanceResult');
    await page.click('#advanceResult');
    await buttonSays(page, 'See the total');
    assert.equal(await page.locator('#skipAll').count(), 0, 'nothing left to skip');
    await page.click('#advanceResult');
    await page.locator('.tally').waitFor();
    await page.click('#advanceResult');
    await page.locator('#screen-home').waitFor();
    assert.equal(await page.locator('#seeResults').count(), 0, 'nothing waits any more');
    await page.reload();
    await page.waitForFunction(() => window.T?.hub?.myBets);
    assert.equal(await waiting(page), 0, 'and nothing plays again after a relaunch');
  });

  await scenario('bigWinWaiting', async (page) => {
    // ten of them, and out at once
    await page.evaluate(() => {
      const [settled] = T.hub.myBets.filter((bet) => bet.settledAt);
      T.hub.myBets = Array.from({length: 10}, (_, index) => ({...settled, id: `copy-${index}`}));
    });
    await page.click('#seeResults');
    await page.click('#skipAll');
    assert.equal(await page.locator('.tally li').count(), 10);
    assert.equal(await waiting(page), 0);
  });

  // a week that is final, its results not watched: no ticket, table, bracket or profile says how it went
  await scenario('bigWinWaiting', async (page) => {
    const show = (...screens) => page.evaluate((list) => T.navigator.resetTo({screen: 'home'}, ...list), screens);
    const says = (words) => page.getByText(words).first().waitFor();
    const spoiler = /\b(Won|Lost|Paid|Push|Void)\b/;
    const bet = await page.evaluate(() => {
      const [unseen] = T.unseenResults();
      T.hub.myBets = T.hub.myBets.map((one) => (one.settledAt ? {...one, weekId: 's0-w1'} : one));
      return {id: unseen.id, gameId: unseen.legs[0].gameId};
    });
    assert.ok(await page.evaluate(() => T.isMySeasonHeld()));
    await page.evaluate((id) => void T.openTicket(id), bet.id);
    await page.locator('[role=dialog] .ticket.open').waitFor();
    assert.doesNotMatch(await page.locator('[role=dialog]').innerText(), spoiler);
    await page.locator('[role=dialog]').getByRole('button', {name: 'A result is in'}).click();
    await page.locator('#screen-result').waitFor();
    assert.equal(await waiting(page), 2, 'the ticket leads to its own result');
    await page.evaluate(() => (T.standingsView.tab = 'season'));
    await show({screen: 'standings'});
    await says('Your results come first');
    assert.equal(await page.locator('#screen-standings li').count(), 0, 'no season table');
    await show({screen: 'bracket'});
    await says('Your results come first');
    await page.evaluate(() => T.unseenResults().forEach((one) => T.markSeen(one.id)));
    await page.getByText('Your results come first').waitFor({state: 'detached'});
  });

  // reduced motion: the result is simply there
  await scenario(
    'bigWinWaiting',
    async (page) => {
      await page.click('#seeResults');
      await buttonSays(page, 'Next result');
    },
    'reduce',
  );

  await scenario('midSeason', async (page) => {
    const row = page.locator('.item', {hasText: 'ParlayPenguin'}).first();
    await row.getByRole('button', {name: 'React'}).click();
    await row.getByRole('button', {name: 'Fire'}).click();
    await page.waitForFunction(() => T.hub.feed.some((item) => item.reactions.fire?.includes(T.hub.memberId)));
    await row.getByRole('button', {name: 'Tail'}).click();
    await row.getByRole('button', {name: 'On your slip'}).waitFor();
    const tailed = await page.evaluate(() => T.slip.picks.length && T.slip.tailedBetId);
    assert.ok(tailed.startsWith('sample-parlaypenguin.nba-mia-mil:spread.'), tailed);
  });
  await scenario('offline', async (page) => {
    const row = page.locator('.item').first();
    await row.getByRole('button', {name: 'React'}).click();
    await row.getByRole('button', {name: 'Laugh'}).click();
    await row.locator('.problem').waitFor();
    assert.equal(await row.locator('[aria-pressed=true]').count(), 0, 'the reaction goes back');
    assert.equal(await page.getByRole('button', {name: 'Tail'}).count(), 0, 'no tailing offline');
  });
  await scenario('bustedOut', async (page) => {
    assert.equal(await page.getByText('You’re out of chips for this week').count(), 1);
    assert.equal(await page.locator('#goToOdds, .boosted, .tail').count(), 0, 'nothing invites another bet');
  });
  console.log('Passed home: results shown once each, skipped without loss; reactions and tails land');
} finally {
  await browser.close();
}
