// Run with Playwright. What the phone knows beyond its newest bets, and what it must not say yet: past weeks and seasons
// from history/{memberId}, results held back until they are seen, the boosted game's own boost, and when a username may
// change again.
/* global standIn -- the stand-in in the page (test/support/store.js) */
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage, setAnimationSpeed} from './support/app.js';
import fakeData, {smallHub} from './support/store.js';

const browser = await launch({webgl: false});
async function hubPage(query, run, seed) {
  const page = await newPhonePage(browser);
  await setAnimationSpeed(page, 10);
  if (seed) await page.addInitScript(fakeData, seed);
  await page.goto((await appUrl()) + query);
  await page.waitForFunction(() => window.T?.hub?.myBets && T.hub.standings && T.hub.week && T.hub.chips !== null);
  await run(page);
  assert.deepEqual(page.errors, [], query);
  await page.context().close();
}
const go = async (page, ...screens) => {
  await page.evaluate((stack) => T.navigator.resetTo(...stack.map((screen) => ({screen}))), screens);
  await page.locator('#screen-' + screens.at(-1)).waitFor();
};
/** everything a screen says, to the eye or to a screen reader */
const wordsOf = (page) =>
  page.evaluate(() =>
    [
      document.querySelector('main, #app, body').innerText,
      ...[...document.querySelectorAll('[aria-label]')].map((one) => one.getAttribute('aria-label')),
    ].join('\n'),
  );
const bar = (page) => page.locator('#bankrollResults');

try {
  // ---- results not seen yet: every tab keeps quiet, for a win and for a loss alike
  for (const status of ['won', 'lost'])
    await hubPage('?scenario=bigWinWaiting', async (page) => {
      const chips = await page.evaluate((only) => {
        T.pace.scale = 1000;
        T.hub.myBets = T.hub.myBets.filter((bet) => !T.unseenResults().includes(bet) || bet.status === only);
        return T.hub.chips.toLocaleString('en-US');
      }, status);
      for (const tab of ['home', 'odds', 'bets', 'standings', 'profile']) {
        await go(page, tab);
        const words = await wordsOf(page);
        assert.ok(!words.includes(chips), `${tab} gives the bankroll away (${status})`);
        assert.ok(!/Bankroll: /.test(words) && (await bar(page).isVisible()), `${tab} says where the results are`);
      }
      assert.equal(await page.evaluate(() => T.myWeek().profit), null);
      // the bet slip works with what is really there
      await page.evaluate(() => {
        const market = T.hub.boards.nfl.markets.find(({kind, gameId}) => {
          return kind === 'spread' && T.gameById(gameId).state === 'scheduled';
        });
        T.toggleSelection(market.id, 'home');
        T.setStake(50);
      });
      await go(page, 'odds', 'slip');
      const left = (Number(chips.replace(',', '')) - 50).toLocaleString('en-US');
      await page.getByText(`${left} chips stay in your bankroll.`).waitFor();
      // the corner leads to them, and once they are seen everything lights up
      await go(page, 'bets');
      await bar(page).click();
      await page.locator('#screen-result').waitFor();
      await page.evaluate(() => T.unseenResults().forEach((bet) => T.markSeen(bet.id)));
      await go(page, 'bets');
      assert.equal(await bar(page).count(), 0);
      assert.ok((await wordsOf(page)).includes(`Bankroll: ${chips} chips`));
      assert.notEqual(await page.evaluate(() => T.myWeek().profit), null);
    });

  // betting closed: my row stays blank and unplaced, and nobody else's place says anything about me
  await hubPage('?scenario=bettingClosed', async (page) => {
    const held = await page.evaluate(() => {
      T.pace.scale = 1000;
      T.markBankrollsWatched();
      T.hub.myBets = T.hub.myBets.map((bet) => (bet.settledAt ? {...bet, settledAt: Date.now() + 1000} : bet));
      const mine = T.weekRows(true).find((row) => row.memberId === T.hub.memberId);
      const home = T.standingRows().find((row) => row.isMe);
      return {row: [mine.chips, mine.place, mine.won + mine.lost], home: [home.place, home.profit]};
    });
    assert.deepEqual(held, {row: [null, null, 0], home: [null, null]});
    await go(page, 'standings');
    await page.getByText('Your results come first').waitFor();
    assert.ok(!(await wordsOf(page)).includes(String(await page.evaluate(() => T.hub.chips.toLocaleString('en-US')))));
  });

  // out of chips, not seen yet: neither said nor hidden behind an invitation to bet
  await hubPage('?scenario=bustedOut', async (page) => {
    await page.evaluate(() => {
      T.hub.myBets = T.hub.myBets.map((bet) =>
        bet.weekId === T.hub.week.id ? {...bet, settledAt: Date.now() + 1000} : bet,
      );
    });
    await bar(page).waitFor();
    assert.equal(await page.getByText('You’re out of chips').count(), 0);
    assert.equal(await page.locator('#goToOdds, .boosted, .tail').count(), 0);
    await go(page, 'bets');
    await page.getByText('Your results are in. See how they went first.').waitFor();
  });

  // ---- weeks and trophies that have left the phone, and the seasons before
  await hubPage('', async (page) => {
    await go(page, 'profile');
    await page.locator('.case .place').first().waitFor();
    const caseSays = () => page.locator('.case .words').innerText();
    const before = await caseSays();
    assert.match(before, /Past seasons\s+Season 2\s+3rd of 12\s+Season 1\s+Champion/);
    await page.evaluate(() => (T.hub.myBets = T.hub.myBets.filter((bet) => bet.weekId === T.hub.week.id)));
    assert.equal(await caseSays(), before, 'the trophies stay when their bets have gone');
    await page.locator('.place.earned', {hasText: 'Season 1'}).click();
    await page.getByText('Champion, 1st of 12 in the regular season.').waitFor();
    // someone else's season, from what is final
    await page.evaluate(() => {
      T.navigator.resetTo(
        {screen: 'home'},
        {screen: 'member', memberId: T.hub.members.find((one) => one.username === 'ChalkWitch').id},
      );
    });
    await page.getByText('Past seasons').waitFor();
    assert.equal(await page.locator('.weeks li').count(), 7);
    assert.match(await page.locator('.past').innerText(), /Season 1\s+\w+ of 12\. You won it\./);

    // ---- what a counted week needs is on Home, with what happens otherwise; My bets has what is left to use
    await go(page, 'home');
    assert.match(
      await page.locator('.countedWeek').innerText(),
      /needs both:[\s\S]*Settled bets[\s\S]*Chips that count[\s\S]*A bet adds the chips you put on it, or what it would win if that’s less[\s\S]*scored as beating 4 in 10 people, or worse if your profit earned less/,
    );
    await go(page, 'bets');
    assert.match(await page.locator('.week dl').innerText(), /Boosts left[\s\S]*Boosted game[\s\S]*All In/);
  });

  // ---- the boosted game's own boost: shown where it can be used, gone once it has been
  await hubPage('', async (page) => {
    await go(page, 'odds');
    await page.evaluate(() => (T.pace.scale = 0.05));
    const tag = page.locator('.boost', {hasText: 'Extra 30% boost'});
    await tag.waitFor();
    assert.equal(await tag.count(), 1);
    const left = () => page.evaluate(() => [T.myWeek().boostsLeft, T.myWeek().isGameBoostLeft]);
    const [regular, isLeft] = await left();
    assert.ok(isLeft);
    await page.evaluate(() => {
      T.toggleSelection(`${T.hub.week.boostedGameId}:spread`, 'home');
      T.setStake(50);
      T.setBoost(true);
    });
    assert.ok(await page.evaluate(() => T.slipView().picks[0].hasGameBoost && T.slipView().picks[0].isBoosted));
    await page.evaluate(() => T.placeSlip());
    await page.waitForFunction(() => T.slipView().phase === 'accepted' && !T.myWeek().isGameBoostLeft);
    assert.deepEqual(await left(), [regular, false], 'the other boosts are untouched');
    await tag.waitFor({state: 'detached'});

    // ---- a username changed too recently says when it can change again
    await go(page, 'profile');
    const change = async (name) => {
      await page.click('#changeUsername');
      await page.fill('#newUsername', name);
      await page.click('#saveUsername');
    };
    await change('FirstChange');
    await page.locator('#newUsername').waitFor({state: 'detached'});
    await change('SecondChange');
    await page.getByText(/You can change your username again on \w+, \w+ \d+\./).waitFor();
  });

  // ---- the real source: one document a member; without it (older data, older rules) my own bets speak
  const seed = smallHub();
  const kept = {
    number: 1,
    profit: 420,
    settledBets: 6,
    isCounted: true,
    wins: 4,
    losses: 2,
    pushes: 0,
    kept: [],
  };
  // the second week of a season
  const week = {...seed.docs['weeks/s-w1'], id: 's-w2', number: 2};
  delete seed.docs['weeks/s-w1'];
  seed.docs['weeks/s-w2'] = week;
  seed.docs['weeks/s-w2/bankrolls/u1'] = {chips: 800};
  await hubPage(
    '',
    async (page) => {
      await page.evaluate(() => (window.release = T.showHistory('u1')));
      await page.waitForFunction(() => T.hub.history.u1 === null);
      const profits = () => page.evaluate(() => T.mySeason().weeks.map((week) => week.profit));
      const before = await profits();
      await page.evaluate((record) => {
        const seasons = {
          s: {weeks: {1: record}, end: null},
          s0: {weeks: {1: record}, end: {rank: 2, members: 9, isInPlayoffs: true, championId: 'gone'}},
        };
        standIn.set('history/u1', {memberId: 'u1', seasons});
      }, kept);
      await page.waitForFunction(() => T.hub.history.u1);
      const after = await profits();
      assert.equal(after[0], 420);
      assert.deepEqual([before[0], after.slice(1)], [0, before.slice(1)]);
      const [past] = await page.evaluate(() => T.mySeason().past);
      assert.deepEqual([past.number, past.honours.map((one) => one.kind)], [0, ['playoffs', 'bestWeek']]);

      const refusal = (retryAt) =>
        page.evaluate((at) => {
          const details = {code: 'usernameChangedRecently', retryAt: at};
          standIn.answers.changeUsername = () => ({throw: {code: 'functions/failed-precondition', details}});
          return T.changeUsername('Another').catch((error) => T.callMessage(error));
        }, retryAt);
      const day = new Date(2030, 0, 1, 16, 15).getTime();
      assert.equal(await refusal(day), 'You can change your username again on Tuesday, January 1.');
      assert.equal(await refusal(undefined), 'You can change your username once every 7 days. Try again later.');
    },
    seed,
  );
  console.log('Passed history: past seasons, unspoiled results, the boosted game, username refusals');
} finally {
  await browser.close();
}
