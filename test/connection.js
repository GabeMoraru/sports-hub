// Run with Playwright. What the phone does when the connection, the feed or its own clock lets it down: over the Firebase
// source against a stand-in (test/support/store.js). A lost answer is thrown as the Functions SDK throws it.
/* global standIn, firebaseStandIn -- the stand-ins in the page (test/support/store.js, firebase.js) */
import assert from 'node:assert/strict';
import {printOfSlip} from '../src/ui/parts/ticketPrint.ts';
import {appUrl, launch, newPhonePage} from './support/app.js';
import fakeFirebase from './support/firebase.js';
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

  // ---- a live bet, from the board to the slip
  const liveMoneyline = () => {
    const board = JSON.parse(JSON.stringify(T.hub.boards.nfl));
    window.sayLive = (prices) =>
      standIn.setValue('live/401', {
        checkedAt: Date.now(),
        game: {...board.games[0], state: 'live', clockLabel: 'Q1 10:00'},
        markets: prices && [
          {
            ...board.markets[0],
            id: '401:moneyline:live',
            phase: 'live',
            selections: board.markets[0].selections.map((one, index) => ({...one, price: prices[index]})),
          },
        ],
      });
    window.leaveBoard = T.showLive('401');
    window.sayLive([120, -140]);
  };
  const isLiveOn = () => T.marketById('401:moneyline:live')?.status === 'open';
  await check('the slip keeps following its live game once the board is left', async (page) => {
    await page.evaluate(liveMoneyline);
    await until(page, isLiveOn);
    await page.evaluate(() => {
      T.toggleSelection('401:moneyline:live', 'home');
      T.setStake(50);
    });
    await page.evaluate(() => window.leaveBoard());
    assert.deepEqual(
      await page.evaluate(() => [...standIn.present]),
      ['watching/401/u1'],
      'the server keeps reading it',
    );
    const view = await page.evaluate(() => T.slipView());
    assert.equal(view.message, null);
    assert.ok(view.canPlace);
    await page.evaluate(() => T.clearSlip());
    await until(page, () => standIn.present.size === 0);
  });
  await check('a placed bet keeps its own numbers, whatever the line does next', async (page) => {
    await page.evaluate(liveMoneyline);
    await until(page, isLiveOn);
    await placeWith(page, 'lost');
    await page.evaluate(() => {
      T.clearSlip();
      T.toggleSelection('401:moneyline:live', 'home');
      T.setStake(50);
      standIn.answers.placeBet = (input) => {
        const {path, bet} = window.storeBet(input);
        const [leg] = bet.legs;
        const label = 'Chiefs to win';
        const placed = {
          ...bet,
          legs: [{...leg, label, league: 'nfl', marketKind: 'moneyline', phase: 'live', prop: null}],
        };
        standIn.set(path, placed);
        return placed;
      };
      return T.placeSlip();
    });
    await page.evaluate(() => window.sayLive([110, -120]));
    await until(page, () => T.marketById('401:moneyline:live')?.selections[1].price === -120);
    const read = () => page.evaluate(() => [T.slipView().phase, T.slipView().picks[0].price, T.slipView().toWin]);
    assert.deepEqual(await read(), ['accepted', -140, 35]);
    await page.evaluate(() => window.sayLive(null));
    await until(page, () => !T.marketById('401:moneyline:live'));
    assert.deepEqual(await read(), ['accepted', -140, 35], 'nor when the line is gone');
    const view = await page.evaluate(() => T.slipView());
    assert.equal(view.picks[0].label, 'Chiefs to win');
    assert.match(printOfSlip(view).detail, /^Moneyline, /, 'nor what kind of bet it was');
  });

  // ---- a bet the book has is never sent again
  await check('a held live bet leaves the slip with the next pick', async (page) => {
    await page.evaluate(liveMoneyline);
    await until(page, isLiveOn);
    await placeWith(page, 'lost');
    const phases = await page.evaluate(async () => {
      standIn.answers.placeBet = (input) => {
        const {path, bet} = window.storeBet(input);
        const held = {...bet, status: 'pending', legs: bet.legs.map((leg) => ({...leg, phase: 'live', prop: null}))};
        standIn.set(path, held);
        return held;
      };
      T.clearSlip();
      T.toggleSelection('401:moneyline:live', 'home');
      T.setStake(50);
      await T.placeSlip();
      const {phase} = T.slipView();
      // another game's line, tapped during the hold
      const game = {...JSON.parse(JSON.stringify(T.gameById('401'))), id: '402', state: 'scheduled'};
      const other = JSON.parse(JSON.stringify(T.marketById('401:moneyline')));
      T.hub.games['402'] = game;
      T.hub.boards.nfl.markets.push({...other, id: '402:moneyline', gameId: '402'});
      T.toggleSelection('402:moneyline', 'home');
      return [phase, T.slip.picks.map((pick) => pick.marketId).join()];
    });
    assert.deepEqual(phases, ['pending', '402:moneyline']);
  });
  await check('nothing is tailed or faded onto a slip that is being sent', async (page) => {
    await placeWith(page, 'hangs');
    const said = await page.evaluate(async () => {
      const {bet} = window.storeBet({
        requestId: 'theirs',
        legs: [{marketId: '401:moneyline', side: 'away'}],
        stake: 50,
      });
      const theirs = {...bet, memberId: 'u2'};
      const before = [T.canTail(theirs), T.hasOpenLines(theirs), T.canFadeNow(theirs)];
      void T.placeSlip();
      const during = [T.isSending(), T.tail(theirs), T.fade(theirs), T.slip.picks[0].side];
      // out of chips: neither is offered
      T.hub.chips = 0;
      return [before, during, [T.canTail(theirs), T.canFadeNow(theirs)]];
    });
    assert.deepEqual(said, [
      [true, true, true],
      [true, false, false, 'home'],
      [false, false],
    ]);
  });
  await check('back from a placed bet finishes the slip', async (page) => {
    await placeWith(page, 'lost');
    await page.evaluate(async () => {
      T.firstRunSaved.value.hasSeenPractice = true;
      standIn.answers.placeBet = (input) => window.storeBet(input).bet;
      T.navigator.push({screen: 'slip'});
    });
    await page.locator('#placeBet').click();
    await until(page, () => T.slipView().phase === 'accepted');
    await page.locator('#back').click();
    await until(page, () => T.navigator.depth === 1 && !T.slip.picks.length);
  });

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

  await check('an old live copy does not hide what the board has read since', async (page) => {
    await page.evaluate(() => {
      const board = JSON.parse(JSON.stringify(T.hub.boards.nfl));
      const asOf = (clockLabel) => ({...board.games[0], state: 'live', clockLabel});
      standIn.set('boards/nfl', {...board, checkedAt: Date.now() - 60_000, games: [asOf('Q3 8:42')]});
      window.sayLive = (checkedAt, clockLabel) =>
        standIn.setValue('live/401', {checkedAt, game: asOf(clockLabel), markets: []});
      window.sayBoard = (clockLabel) =>
        standIn.set('boards/nfl', {...board, checkedAt: Date.now(), games: [asOf(clockLabel)]});
      window.sayLive(Date.now() - 3_600_000, 'Q1 6:40');
      T.showLive('401');
    });
    const clock = () => T.hub.games['401'].clockLabel;
    await until(page, () => T.hub.quietLive['401']);
    assert.equal(await page.evaluate(clock), 'Q3 8:42');
    await page.evaluate(() => window.sayBoard('Q3 8:00'));
    await until(page, () => T.hub.games['401'].clockLabel === 'Q3 8:00');
    await page.evaluate(() => window.sayLive(Date.now(), 'Q3 7:55'));
    await until(page, () => T.hub.games['401'].clockLabel === 'Q3 7:55');
    await page.evaluate(() => window.sayBoard('Q3 7:59'));
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(clock), 'Q3 7:55', 'while it comes, the live copy is the newer one');
  });

  await check(
    'the scores since a board was written are shown with it, whichever of the two comes first',
    async (page) => {
      await page.evaluate(() => {
        const board = JSON.parse(JSON.stringify(T.hub.boards.nfl));
        const live = {...board.games[0], state: 'live', homeScore: 3, awayScore: 0, clockLabel: 'Q1 5:00'};
        window.sayDocument = (writtenAt, homeScore) =>
          standIn.set('boards/nfl', {...board, writtenAt, checkedAt: writtenAt, games: [{...live, homeScore}]});
        window.sayChanges = (since, homeScore) =>
          standIn.setValue('boardChanges/nfl', {since, checkedAt: since + 1, games: {401: {homeScore}}});
        window.sayDocument(1000, 3);
        window.sayChanges(1000, 10);
      });
      await until(page, () => T.hub.games['401'].homeScore === 10);
      // the changes of a document that is still on its way
      await page.evaluate(() => window.sayChanges(2000, 24));
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => T.hub.games['401'].homeScore), 10);
      await page.evaluate(() => window.sayDocument(2000, 17));
      await until(page, () => T.hub.games['401'].homeScore === 24);
    },
  );

  await check('the first to open a live game is told why its lines are locked', async (page) => {
    await page.evaluate(() => {
      const board = JSON.parse(JSON.stringify(T.hub.boards.nfl));
      const game = {...board.games[0], state: 'live', clockLabel: 'Q3 8:42'};
      standIn.set('boards/nfl', {...board, checkedAt: Date.now(), games: [game]});
      window.sayLive = () => standIn.setValue('live/401', {checkedAt: Date.now(), game, markets: []});
      T.navigator.push({screen: 'game', gameId: '401'});
    });
    const words = page.getByText('Waiting for live prices, up to a minute.');
    await words.waitFor();
    await page.evaluate(() => window.sayLive());
    await words.waitFor({state: 'detached'});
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

  // ---- the data's code never came, on a connection the phone calls fine
  for (const way of ['the return to the app', 'Try again']) {
    const page = await newPhonePage(browser);
    let isLost = true;
    await page.route(/\/firebaseSource-[^/]+\.js/, (route) => (isLost ? route.abort() : route.continue()));
    await page.addInitScript(fakeData, smallHub());
    await page.goto(url);
    await page.locator('#loadAgain').waitFor();
    isLost = false;
    if (way === 'Try again') await page.locator('#loadAgain').click();
    else await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
    await until(page, () => window.T?.hub?.status === 'ready').catch(() =>
      failures.push(way + ' did not load it again'),
    );
    await page.context().close();
  }

  // ---- a new account: refused until it has its username, then synced without another launch
  {
    const page = await newPhonePage(browser);
    await page.addInitScript(() => {
      window.refuseWatches = true;
      window.paceScaleAtLoad = 0.02;
    });
    await page.addInitScript(fakeFirebase, {uid: 'u1'});
    await page.addInitScript(fakeData, smallHub());
    await page.goto(url);
    await until(page, () => window.T?.account?.signedIn);
    await page.evaluate(() => {
      window.refuseWatches = false;
      T.firstRunSaved.value.hasSeenPractice = true;
    });
    const isSynced = () => Object.keys(firebaseStandIn.documents()).some((path) => path.includes('firstRun'));
    await until(page, isSynced).catch(() => failures.push('a new member’s settings never reached the account'));
    await page.context().close();
  }

  assert.deepEqual(failures, []);
  console.log('Passed connection: lost answers, offline, saved prices, a silent feed, a wrong clock, broken watches');
} finally {
  await browser.close();
}
