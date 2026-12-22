// Run with Playwright. What the phone does when the connection, the feed or its own clock lets it down: over the Firebase
// source against a stand-in (test/support/store.js). A lost answer is thrown as the Functions SDK throws it.
/* global standIn -- the stand-in in the page (test/support/store.js) */
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage} from './support/app.js';
import fakeData, {smallHub} from './support/store.js';

const HOUR = 3_600_000;
const url = await appUrl();
const browser = await launch({webgl: false});
const until = (page, predicate) => page.waitForFunction(predicate, null, {timeout: 15000});

async function openHub(seed, prepare) {
  const page = await newPhonePage(browser);
  if (prepare) await page.addInitScript(prepare);
  await page.addInitScript(fakeData, seed);
  await page.goto(url);
  await until(page, () => window.T?.hub?.myBets && T.hub.boards.nfl && T.hub.chips !== null);
  return page;
}
/** a page of its own for each case; one that fails says which */
async function check(what, run, seed = smallHub(), prepare) {
  const page = await openHub(seed, prepare);
  try {
    await run(page);
    assert.deepEqual(page.errors, []);
  } catch (error) {
    failures.push(what + ': ' + error.message);
  }
  await page.context().close();
}
const failures = [];

/** puts 50 on the Chiefs; placeBet stores the bet as the server does, and `answer` decides what the phone hears */
const placeWith = (page, answer) =>
  page.evaluate((answer) => {
    window.storeBet = ({requestId, legs, stake}) => {
      const path = 'bets/u1.' + requestId;
      const bet = {
        id: 'u1.' + requestId,
        memberId: 'u1',
        weekId: 's-w1',
        kind: 'single',
        legs: legs.map((leg) => ({
          ...leg,
          gameId: '401',
          league: 'nfl',
          marketKind: 'moneyline',
          line: null,
          price: leg.seenPrice,
          phase: 'pregame',
          result: 'open',
          label: 'Chiefs',
          gameLabel: 'BUF @ KC',
        })),
        stake,
        payout: stake * 2,
        status: 'open',
        placedAt: Date.now(),
        offer: null,
        offeredPrice: null,
        isAllIn: false,
        isShared: false,
      };
      return {path, bet};
    };
    window.answer = answer;
    standIn.answers.placeBet = (input) => {
      const {path, bet} = window.storeBet(input);
      if (window.answer === 'stored, answer lost') standIn.set(path, bet);
      return window.answer === 'hangs' ? new Promise(() => {}) : {throw: {code: 'functions/internal'}};
    };
    T.toggleSelection('401:moneyline', 'home');
    T.setStake(50);
  }, answer);
const requestIds = (page) =>
  page.evaluate(() => standIn.calls.filter((call) => call.name === 'placeBet').map((call) => call.input.requestId));

try {
  // ---- a bet whose answer never came
  await check('a dropped request is a lost connection, and its retry the same bet', async (page) => {
    await placeWith(page, 'lost');
    await page.evaluate(() => T.placeSlip());
    assert.match(await page.evaluate(() => T.slipView().message), /No connection/);
    // the price ticks and the stake changes between the two tries: still the same bet
    await page.evaluate(() => {
      const board = {games: [T.gameById('401')], markets: [T.marketById('401:moneyline')]};
      const plain = JSON.parse(JSON.stringify(board));
      plain.markets[0].selections[1].price = -135;
      standIn.set('boards/nfl', plain);
    });
    await until(page, () => T.marketById('401:moneyline').selections[1].price === -135);
    await page.evaluate(() => (T.setStake(75), T.placeSlip()));
    // refused by the server, which says nothing about the first try
    await page.evaluate(() => {
      standIn.answers.placeBet = () => ({
        throw: {code: 'functions/resource-exhausted', details: {code: 'tooManyRequests'}},
      });
      return T.placeSlip();
    });
    await page.evaluate(() => T.placeSlip());
    const ids = await requestIds(page);
    assert.equal(ids.length, 4);
    assert.equal(new Set(ids).size, 1, 'one request id: ' + ids);
  });
  await check('every way the SDK says "no answer" is a lost connection', async (page) => {
    const codes = await page.evaluate(async () => {
      const said = [];
      for (const code of ['internal', 'cancelled', 'deadline-exceeded', 'unavailable', 'unauthenticated']) {
        standIn.answers.changeUsername = () => ({throw: {code: 'functions/' + code}});
        said.push(
          await T.changeUsername('Other').then(
            () => 'ok',
            (error) => error.code,
          ),
        );
      }
      return said;
    });
    assert.deepEqual(codes, ['offline', 'offline', 'offline', 'offline', 'unknown']);
  });
  await check('a bet that was placed without an answer shows as placed', async (page) => {
    await placeWith(page, 'stored, answer lost');
    await page.evaluate(() => T.placeSlip());
    await until(page, () => T.hub.myBets.length === 1);
    await until(page, () => T.slipView().phase === 'accepted');
  });
  await check('and is not offered again after the slip was changed', async (page) => {
    await placeWith(page, 'lost');
    await page.evaluate(() => T.placeSlip());
    const [id] = await requestIds(page);
    await page.evaluate((requestId) => {
      T.setStake(80);
      const legs = [{marketId: '401:moneyline', side: 'home', seenLine: null, seenPrice: -140}];
      const {path, bet} = window.storeBet({requestId, legs, stake: 50});
      standIn.set(path, bet);
    }, id);
    await until(page, () => T.slipView().phase === 'accepted');
    assert.equal(await page.evaluate(() => T.slipView().totalStake), 50, 'the stake the server has');
  });
  await check('a call that hangs gives up', async (page) => {
    await placeWith(page, 'hangs');
    // 15 s of app time in 0.15
    await page.evaluate(() => void (T.pace.scale = 0.01));
    await page.evaluate(() => void T.placeSlip());
    await until(page, () => T.slipView().phase === 'rejected');
    assert.match(await page.evaluate(() => T.slipView().message), /No connection/);
  });

  // ---- offline
  await check('offline, the slip offers no bet', async (page) => {
    await placeWith(page, 'lost');
    assert.ok(await page.evaluate(() => T.slipView().canPlace));
    await page.evaluate(() => (T.hub.isOffline = true));
    const view = await page.evaluate(() => T.slipView());
    assert.equal(view.canPlace, false);
    assert.match(view.message, /offline/);
  });

  // ---- prices from this device's copy
  const checkedAt = Date.now() - 3 * HOUR;
  const saved = smallHub();
  saved.fromCache = true;
  Object.assign(saved.docs['boards/nfl'], {checkedAt});
  saved.docs['boards/nfl'].markets[0].checkedAt = checkedAt - HOUR;
  await check(
    'saved prices are old prices',
    async (page) => {
      const read = () => page.evaluate(() => [T.hub.isStale, T.hub.updatedAt]);
      assert.deepEqual(await read(), [true, checkedAt]);
      await page.evaluate(() => {
        standIn.fromCache = false;
        standIn.tellAgain();
      });
      await until(page, () => !T.hub.isStale);
      assert.deepEqual(await read(), [false, checkedAt], 'the time is the board’s, not when it arrived');
    },
    saved,
  );

  // ---- a live feed that stops
  await check('live prices nobody reads are suspended', async (page) => {
    await page.evaluate(() => {
      T.showLive('401');
      const board = JSON.parse(JSON.stringify(T.hub.boards.nfl));
      window.sayLive = (checkedAt) =>
        standIn.setValue('live/401', {
          checkedAt,
          game: {...board.games[0], state: 'live', clockLabel: 'Q1 10:00'},
          // a price that has not moved for an hour is still a good price while the game is being read
          markets: [{...board.markets[0], id: '401:moneyline:live', phase: 'live', checkedAt: checkedAt - 3_600_000}],
        });
      window.sayLive(Date.now());
    });
    const status = () => T.marketsOfGame('401').find((market) => market.phase === 'live')?.status;
    await until(page, () => T.marketsOfGame('401').some((market) => market.phase === 'live'));
    assert.equal(await page.evaluate(status), 'open');
    await page.evaluate(() => {
      T.toggleSelection('401:moneyline:live', 'home');
      T.setStake(50);
      window.sayLive(Date.now() - 74_000);
    });
    // nothing more is said: the prices grow old by themselves
    await until(page, () => T.marketById('401:moneyline:live')?.status === 'suspended');
    assert.match(await page.evaluate(() => T.slipView().message), /Waiting for live prices/);
    await page.evaluate(() => window.sayLive(Date.now()));
    await until(page, () => T.marketById('401:moneyline:live')?.status === 'open');
  });

  // ---- a phone whose clock is a day ahead
  const DAY = 24 * HOUR;
  const wrongClock = smallHub(Date.now() - DAY);
  wrongClock.clockOffset = -DAY;
  await check(
    'a wrong clock closes no line',
    async (page) => {
      await placeWith(page, 'lost');
      await until(page, () => T.slipView().canPlace);
    },
    wrongClock,
  );

  // ---- a watch that broke off
  await check(
    'a broken watch starts again, later each time',
    async (page) => {
      await page.evaluate(() => void (T.pace.scale = 0.05));
      const broken = async () => {
        await page.evaluate(() => standIn.fail('boards/nfl', 'permission-denied'));
        assert.equal(await page.evaluate(() => standIn.watching('boards/nfl')), 0);
        const from = Date.now();
        await until(page, () => standIn.watching('boards/nfl') === 1);
        return Date.now() - from;
      };
      await broken();
      await page.evaluate(() => {
        const board = JSON.parse(JSON.stringify(T.hub.boards.nfl));
        board.markets[0].selections[0].price = 175;
        standIn.set('boards/nfl', board);
      });
      await until(page, () => T.marketById('401:moneyline').selections[0].price === 175);
      // refused again and again without a word from the server in between
      await page.evaluate(() => (standIn.fromCache = true));
      const waits = [];
      for (let time = 0; time < 5; time++) waits.push(await broken());
      assert.ok(waits[4] > waits[0] * 4 && waits[4] >= 750, 'the waits grow: ' + waits);
    },
    smallHub(),
    () => (console.error = () => {}),
  );

  assert.deepEqual(failures, []);
  console.log('Passed connection: lost answers, offline, saved prices, a silent feed, a wrong clock, broken watches');
} finally {
  await browser.close();
}
