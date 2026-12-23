// Run with Playwright. Home and Results as they are used: results are shown once, in order, and never again; skipping
// loses none of them; ten work like one; a reaction and a tail from the feed do what they say.
import assert from 'node:assert/strict';
import {appUrl, IPHONES, launch, newPhonePage, setAnimationSpeed} from './support/app.js';
import {showScene} from './support/scenes.js';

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
    await row.getByRole('button', {name: 'On slip'}).waitFor();
    const tailed = await page.evaluate(() => T.slip.picks.length && T.slip.tailedBetId);
    assert.ok(tailed.startsWith('sample-parlaypenguin.nba-mia-mil:spread.'), tailed);
    // shared with a reason: it is on the bet the book takes
    await page.evaluate(() => {
      T.setShared(true);
      T.setPickReason('gutFeel');
      T.setStake(25);
      return T.placeSlip();
    });
    await page.waitForFunction(() => T.hub.myBets.some((bet) => bet.pickReason === 'gutFeel' && bet.tailedBetId));

    // a face is the photo its member chose to show, and never says where it is shown; without one, or when it fails,
    // the initial
    const photo = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
    await page.evaluate((good) => {
      const photos = {ParlayPenguin: good, moose: 'data:image/png,broken'};
      T.pace.scale = 1000;
      T.hub.members = T.hub.members.map((one) => ({...one, photoUrl: photos[one.username] ?? ''}));
      T.openTab('standings');
    }, photo);
    await page.locator('.face img.loaded').first().waitFor();
    await page.waitForFunction(() => document.querySelectorAll('#screen-standings .face img').length === 1);
    assert.equal(await page.locator('.face img').getAttribute('referrerpolicy'), 'no-referrer');
  });
  await scenario('offline', async (page) => {
    const row = page.locator('.item').first();
    const mine = () => row.locator('[aria-pressed=true]').evaluateAll((all) => all.map((one) => one.ariaLabel));
    await row.waitFor();
    assert.deepEqual(await mine(), ['Respect, 1']);
    await row.getByRole('button', {name: 'React'}).click();
    await row.getByRole('button', {name: 'Laugh'}).click();
    assert.ok((await mine()).includes('Laugh, 1'), 'it lands before the server has answered');
    await row.locator('.problem').waitFor();
    await row.getByRole('button', {name: 'Laugh'}).waitFor({state: 'detached'});
    assert.deepEqual(await mine(), ['Respect, 1'], 'and goes back when it is refused');
    assert.equal(await page.locator('.tail').count(), 0, 'no tailing offline');
  });
  await scenario('bustedOut', async (page) => {
    assert.equal(await page.getByText('You’re out of chips for this week').count(), 1);
    assert.equal(await page.locator('#goToOdds, .boosted, .tail').count(), 0, 'nothing invites another bet');
  });
  // ---- the parts together: what comes first, and that no two of them disagree
  const top = (page, selector) =>
    page.evaluate((one) => document.querySelector(one)?.getBoundingClientRect().top ?? null, selector);
  await scenario('midSeason', async (page) => {
    // a live game I have a bet on: my bets before the places. Decided as Home opens
    assert.ok((await top(page, '.tickets')) < (await top(page, '#seePlace')), 'live bets lead');

    // the show of a round won waits for my results
    await page.evaluate(showScene, 'homeTuesday');
    assert.equal(await page.evaluate(() => T.isClinchWaiting()), false);
    await page.evaluate(() => T.unseenResults().forEach((bet) => T.markSeen(bet.id)));
    assert.equal(await page.evaluate(() => T.isClinchWaiting()), true);
    assert.equal(await page.evaluate(() => T.isNewsWaiting()), true, 'nothing else may talk over it');
    // Tuesday in the playoffs, everything at once: one thing asks for a tap, and nothing gives another away
    await page.evaluate(showScene, 'homeTuesdayOut');
    await page.locator('#seeResults').waitFor();
    assert.equal(await page.locator('#seeRecap, #seeBracket, #goToOdds, .beat').count(), 0, 'results come alone');
    await page.evaluate(() => T.unseenResults().forEach((bet) => T.markSeen(bet.id)));
    await page.locator('#seeRecap').waitFor();
    assert.ok((await top(page, '.beat')) < (await top(page, '#seeRecap')), 'what happened, then its story');
    assert.equal(await page.locator('#goToOdds').count(), 0, 'going out asks for no bet');
    const round = /in\s+the (\w+)/;
    const [, told] = (await page.locator('.beat h2').innerText()).match(round);
    // left and come back to: the same round, in the words that stay
    await page.evaluate(() => T.openTab('standings'));
    await page.locator('#screen-standings').waitFor();
    await page.evaluate(() => T.openTab('home'));
    await page.locator('#screen-home').waitFor();
    const [, stays] = (await page.getByText(/^Out in the/).innerText()).match(round);
    assert.equal(stays, told);
  });

  // a round won goes up on the bracket by itself, but never before the place a tapped notification still leads to
  await scenario('playoffs', async (page) => {
    await page.evaluate(() => {
      T.navigator.resetTo({screen: 'home'});
      T.notifications.asked = 'result';
    });
    await page.waitForTimeout(900);
    assert.deepEqual(await page.evaluate(() => [T.isClinchWaiting(), T.navigator.current.screen]), [true, 'home']);
  });

  // a live price is still there on the slip of someone with no bet on that game: the board has let go of it by then
  await scenario('firstWeek', async (page) => {
    await page.evaluate(() => {
      T.pace.scale = 1000;
      T.openTab('odds');
      T.chooseBoardTab('nfl');
    });
    const live = await page
      .waitForFunction(
        () =>
          Object.values(T.hub.liveMarkets)
            .flat()
            .find((market) => market.status === 'open')?.id,
      )
      .then((found) => found.jsonValue());
    await page.evaluate((id) => T.toggleSelection(id, T.marketById(id).selections[0].side), live);
    await page.click('#openSlip');
    await page.locator('#screen-odds').waitFor({state: 'detached'});
    assert.notEqual(await page.evaluate((id) => T.marketById(id), live), null, 'the slip holds it');
    assert.equal(await page.getByText('Line closed').count(), 0);

    // placed: the ticket keeps the numbers the book took, whatever the price does next
    await page.evaluate(() => {
      T.clearSlip();
      T.pace.scale = 0.01;
      const market = T.hub.boards.nfl.markets.find(
        (one) => one.kind === 'spread' && one.status === 'open' && T.gameById(one.gameId).state === 'scheduled',
      );
      T.toggleSelection(market.id, 'home');
      T.setStake(50);
      globalThis.betOn = market.id;
    });
    await page.locator('#placeBet:not([disabled])').click();
    await page.getByText('PLACED').waitFor();
    const says = () => page.locator('#screen-slip .ticket').innerText();
    const before = await says();
    await page.evaluate(
      () => (T.marketById(globalThis.betOn).selections.find((one) => one.side === 'home').price = 400),
    );
    await page.waitForTimeout(200);
    assert.equal(await says(), before);
  });

  // ---- my rival: the verdict, then the draw, once each, after my results; and nothing of their chips before the closing
  await scenario('newWeek', async (page) => {
    const rival = () => page.evaluate(() => T.rivalIds());
    const results = await page.evaluate(() => {
      T.pace.scale = 1000;
      const settled = T.hub.myBets.filter((bet) => bet.settledAt).slice(0, 2);
      const waiting = settled.map((bet, index) => ({...bet, id: 'late-' + index, settledAt: Date.now()}));
      T.hub.myBets = [...waiting, ...T.hub.myBets];
      return waiting.length;
    });
    assert.equal(await waiting(page), results);
    await page.locator('#seeResults').waitFor();
    assert.equal(await page.locator('.stage, #rivalHeading').count(), 0, 'my results come first');
    assert.deepEqual(await rival(), [], 'and no table names my rival meanwhile');
    await page.evaluate(() => T.unseenResults().forEach((one) => T.markSeen(one.id)));
    await page.getByText('Week 5, you against moose').waitFor();
    await page.locator('#skipRival').press('Enter');
    await page.waitForFunction(() => document.activeElement.matches('.stage h2'));
    await page.getByText('You beat moose').waitFor();
    assert.deepEqual(await rival(), [], 'the draw is still to come');
    await page.evaluate(() => (T.pace.scale = 0.02));
    await page.click('#seeDraw');
    await page.getByText(/^Your rival: /).waitFor();
    const [drawn] = await rival();
    await page.reload();
    await page.waitForFunction(() => window.T?.hub?.myBets && T.hub.standings);
    await page.locator('#rivalHeading').waitFor();
    assert.equal(await page.locator('.stage').count(), 0, 'told once');

    // a copy of my history from before last week was final settles nothing: the server's is on its way
    const isKnown = await page.evaluate(() => {
      T.watchedReveals.value.ids = [];
      const mine = T.hub.history[T.hub.memberId];
      const whole = {...mine.seasons.sample.weeks};
      delete mine.seasons.sample.weeks[5];
      const waiting = T.rivalShowWaiting();
      T.settleVerdict();
      const isSettled = T.hasWatched('verdict ' + T.hub.week.id);
      mine.seasons.sample.weeks = whole;
      T.markRivalShowWatched('draw');
      T.markRivalShowWatched('verdict');
      return waiting !== undefined || isSettled;
    });
    assert.equal(isKnown, false);

    // however it got there, a number of theirs is not shown before betting closes
    await page.evaluate((id) => (T.hub.bankrolls = {...T.hub.bankrolls, [id]: 1777}), drawn);
    const theirs = () => page.evaluate(() => T.rivalBoard().rivals[0].profit);
    assert.equal(await theirs(), null);
    assert.doesNotMatch(await page.locator('#screen-home').innerText(), /777/);
    await page.evaluate(() => (T.hub.week = {...T.hub.week, status: 'bettingClosed'}));
    assert.equal(await theirs(), null, 'nor before everyone’s have turned over');
    await page.evaluate(() => T.markBankrollsWatched());
    await page.locator('section:has(#rivalHeading)').getByText('+777').first().waitFor();
  });

  // the Home Screen guide waits for a visit with no news in it (test/install.js: there it opens)
  const safari = await newPhonePage(browser, {
    phone: IPHONES.pro,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  });
  await safari.goto(`${await appUrl()}?scenario=bigWinWaiting`);
  await safari.waitForFunction(() => window.T?.hub?.myBets);
  await safari.waitForTimeout(3500);
  assert.equal(await safari.locator('[role=dialog]').count(), 0, 'no guide over news');
  console.log('Passed home: results shown once each, skipped without loss; reactions and tails land');
} finally {
  await browser.close();
}
