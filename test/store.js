// Run with Playwright. The phone's data layer (src/app/): the hub store, the bet slip and unseen results, over the
// sample source in every scenario, and over the Firebase source against a stand-in (test/support/store.js).
/* global standIn -- the stand-in in the page (test/support/store.js) */
import assert from 'node:assert/strict';
import {appUrl, launch, newPhonePage} from './support/app.js';
import fakeData, {smallHub} from './support/store.js';

const url = await appUrl();
const browser = await launch({webgl: false});

/** a page with the app running and its store loaded */
async function openHub(query = '', {standIn, page} = {}) {
  page ??= await newPhonePage(browser);
  if (standIn) await page.addInitScript(fakeData, standIn);
  await page.goto(url + query);
  await page.waitForFunction(() => window.T?.hub);
  return page;
}
const until = (page, predicate) => page.waitForFunction(predicate, null, {timeout: 15000});
const loaded = (page) =>
  until(page, () => T.hub.status === 'ready' && T.hub.members && T.hub.myBets && T.hub.boards.nfl && T.hub.standings);
/** holds the sample still; calls still need a short pace to answer */
const setPace = (page, scale) => page.evaluate((value) => void (T.pace.scale = value), scale);
const noErrors = (page, where) => assert.deepEqual(page.errors, [], where);

/** the first open pregame moneylines, one per game */
const moneylines = (page) =>
  page.evaluate(() =>
    Object.values(T.hub.boards)
      .flatMap((board) => board.markets.map((market) => ({market, game: T.gameById(market.gameId)})))
      .filter(({market, game}) => market.kind === 'moneyline' && game.state === 'scheduled')
      .map(({market}) => market.id)
      .sort(),
  );

try {
  // ---- the sample: what is in it
  let page = await openHub('?seed=1');
  await loaded(page);
  const contents = await page.evaluate(() => ({
    members: T.hub.members.length,
    leagues: Object.values(T.hub.boards).filter((board) => board.games.length).length,
    statuses: [...new Set(T.hub.myBets.map((bet) => bet.status))].sort(),
    hidden: T.hub.otherBets.every((bet) => bet.stake === null && bet.payout === null),
    others: T.hub.otherBets.length,
    feed: T.hub.feed.length,
    chips: T.hub.chips,
    record: T.recordAgainst(T.hub.members.find((one) => one.username === 'ParlayPenguin').id),
    sample: T.hub.isSample,
  }));
  assert.equal(contents.members, 12);
  assert.equal(contents.leagues, 5);
  for (const status of ['open', 'won', 'lost', 'push', 'void', 'rejected'])
    assert.ok(contents.statuses.includes(status), 'my bets include ' + status);
  assert.ok(contents.others > 2 && contents.hidden, 'others’ bets show without amounts');
  assert.ok(contents.feed > 4 && contents.sample && contents.chips > 0);
  assert.equal(contents.record.memberId.startsWith('sample-'), true);

  // ---- the slip: single, validation, parlay
  await setPace(page, 1000);
  const [first, second] = await moneylines(page);
  const view = () => page.evaluate(() => T.slipView());
  await page.evaluate((id) => T.toggleSelection(id, 'home'), first);
  assert.equal((await view()).picks.length, 1);
  assert.equal((await view()).canPlace, false, 'no stake yet');
  for (const [stake, words] of [
    [10, /smallest bet is 25/],
    [300, /limit for one game/],
    [5000, /enough chips/],
  ]) {
    await page.evaluate((chips) => T.setStake(chips), stake);
    assert.match((await view()).message, words);
  }
  // against a bet I hold: said before there is a stake
  await page.evaluate(() => T.setStake(null));
  const against = await page.evaluate(() => {
    const [pick] = T.slip.picks;
    const mine = T.hub.myBets;
    const [leg] = mine[0].legs;
    const market = T.marketById(pick.marketId);
    const held = {...leg, gameId: market.gameId, marketKind: 'spread', side: 'away', prop: null, result: 'open'};
    T.hub.myBets = [{...mine[0], id: 'held', weekId: T.hub.week.id, isPractice: false, status: 'open', legs: [held]}];
    const {message, picks} = T.slipView();
    T.hub.myBets = mine;
    return [message, picks[0].problem, T.slipView().message];
  });
  assert.match(against[0], /other side/);
  assert.deepEqual(against.slice(1), [against[0], null]);
  await page.evaluate(() => T.setStake(50));
  let slip = await view();
  assert.ok(slip.canPlace && slip.toWin > 0 && slip.payout === 50 + slip.toWin, JSON.stringify(slip));
  await page.evaluate((id) => T.toggleSelection(id, 'away'), second);
  slip = await view();
  assert.equal(slip.mode, 'parlay');
  assert.ok(slip.parlayPrice > 100 && slip.totalStake === 50);
  await page.evaluate(() => T.setAllIn(true));
  assert.equal((await view()).totalStake, contents.chips, 'All In is every chip');
  await page.evaluate((id) => T.toggleSelection(id, 'away'), second);
  await page.evaluate(() => (T.setAllIn(false), T.setStake(40), T.setBoost(true), T.setShared(true)));
  slip = await view();
  assert.equal(slip.picks.length, 1);
  assert.ok(slip.picks[0].isBoosted || !slip.picks[0].canBoost);

  // ---- placing: pregame is accepted and costs chips
  await setPace(page, 0.05);
  await page.evaluate(() => T.placeSlip());
  await until(page, () => T.slipView().phase === 'accepted');
  await until(page, () => T.hub.myBets.some((bet) => bet.stake === 40 && bet.isShared));
  assert.equal(await page.evaluate(() => T.hub.chips), contents.chips - 40);

  // ---- a second pick from the same game joins at the server's own price; one that can't stays a single, and says why
  const sameGame = await page.evaluate(async () => {
    T.clearSlip();
    T.toggleSelection('nfl-dal-phi:moneyline', 'home');
    T.toggleSelection('nfl-dal-phi:spread', 'home');
    const apart = T.slipView();
    T.toggleSelection('nfl-dal-phi:moneyline', 'home');
    T.toggleSelection('nfl-dal-phi:total', 'over');
    T.setStake(25);
    const shown = T.slipView();
    await T.placeSlip();
    const bet = T.hub.myBets.find((one) => one.sameGamePrice !== undefined);
    return {apart, shown, bet, after: T.slipView()};
  });
  assert.equal(sameGame.apart.mode, 'singles');
  assert.match(sameGame.apart.words, /Swap one/);
  assert.equal(sameGame.shown.mode, 'parlay');
  assert.equal(sameGame.bet?.sameGamePrice, sameGame.shown.parlayPrice, 'the price on screen');
  assert.equal(sameGame.bet.payout, sameGame.shown.payout);
  assert.equal(sameGame.after.parlayPrice, sameGame.shown.parlayPrice, 'and it keeps it once placed');

  // ---- a live bet goes through its hold
  const answered = await page.evaluate(async () => {
    T.clearSlip();
    // wait for a moment the line is open
    for (;;) {
      const market = Object.values(T.hub.liveMarkets)
        .flat()
        .find((one) => one.gameId === 'nba-bos-ny' && one.status === 'open' && one.kind === 'moneyline');
      if (market) T.toggleSelection(market.id, 'home');
      if (T.slip.picks.length) break;
      await new Promise((done) => setTimeout(done, 30));
    }
    T.setStake(25);
    T.acceptChanges();
    await T.placeSlip();
    if (!T.slip.tickets.length) throw new Error(JSON.stringify(T.slipView()));
    return T.slip.tickets[0];
  });
  if (answered.betId) await until(page, () => T.slipView().phase !== 'pending');
  assert.match(await page.evaluate(() => T.slipView().phase), /accepted|oddsChanged|rejected|editing/);

  // ---- the sample plays on: a live game ends and its bets settle
  await setPace(page, 0.01);
  await until(page, () =>
    T.hub.myBets.some((bet) => bet.id.includes('.live-chiefs.') && ['won', 'lost', 'push'].includes(bet.status)),
  );
  noErrors(page, 'mid season');
  const prices = () =>
    page.evaluate(() => T.hub.boards.nba.markets.map((market) => market.selections.map((one) => one.price).join()));
  await page.context().close();

  // ---- the same seed is the same sample
  const twice = [];
  for (let run = 0; run < 2; run++) {
    page = await openHub('?seed=7');
    await setPace(page, 1000);
    await until(page, () => T.hub.boards.nba);
    twice.push(await prices());
    await page.context().close();
  }
  assert.deepEqual(twice[0], twice[1]);

  // ---- scenarios
  const scenario = async (name, check, ready = loaded) => {
    const opened = await openHub('?scenario=' + name);
    await ready(opened);
    await check(opened);
    noErrors(opened, name);
    await opened.context().close();
  };
  const read = (opened, expression) => opened.evaluate(expression);
  await scenario('firstWeek', async (p) => {
    assert.equal(await read(p, () => `${T.hub.week.number} ${T.hub.chips} ${T.hub.myBets.length}`), '1 1000 0');
  });
  await scenario('bustedOut', async (p) => assert.equal(await read(p, () => T.hub.chips), 0));
  await scenario('playoffs', async (p) => {
    await until(p, () => T.hub.bracket?.length === 7);
    assert.equal(await read(p, () => T.hub.bracket.filter((match) => match.winnerId).length), 4);
  });
  await scenario('emptyFeed', async (p) => assert.deepEqual(await read(p, () => T.hub.feed), []));
  await scenario('longNames', async (p) => {
    assert.equal(await read(p, () => T.me().username.length), 16);
    assert.equal(await read(p, () => Math.min(...T.hub.members.map((one) => one.username.length))), 3);
  });
  await scenario('marketsSuspended', async (p) => {
    await until(p, () => Object.keys(T.hub.liveMarkets).length);
    assert.ok(
      await read(p, () =>
        Object.values(T.hub.liveMarkets)
          .flat()
          .every((m) => m.status === 'suspended'),
      ),
    );
  });
  await scenario('offline', async (p) => {
    assert.equal(await read(p, () => T.hub.isOffline), true);
    const code = await read(p, () => T.react('feed-3', 'fire').catch((error) => error.code));
    assert.equal(code, 'offline');
  });
  await scenario('bigWinWaiting', async (p) => {
    const queue = await read(p, () =>
      T.unseenResults().map((bet) => [bet.id.split('.')[1], bet.status === 'won' ? bet.payout - bet.stake : 0]),
    );
    assert.deepEqual(
      queue.map(([name]) => name),
      ['miss', 'small-win', 'longshot'],
    );
    await read(p, () => T.markSeen(T.unseenResults()[0].id));
    assert.equal(await read(p, () => T.unseenResults().length), 2);
    await p.reload();
    await until(p, () => window.T?.hub?.myBets);
    assert.equal(await read(p, () => T.unseenResults().length), 2, 'seen marks survive a relaunch');
    // a bet turned away gave its chips back at once: waiting to be watched, it is not in play as well
    const [before, after] = await read(p, () => {
      T.unseenResults().forEach((bet) => T.markSeen(bet.id));
      const myProfit = () => T.weekRows().find((row) => row.memberId === T.hub.memberId).profit;
      const before = myProfit();
      const id = 'sample.turned-away';
      T.hub.myBets = [{...T.hub.myBets[0], id, status: 'rejected', stake: 75, settledAt: Date.now()}, ...T.hub.myBets];
      return [T.unseenResults().length ? before : null, myProfit()];
    });
    assert.ok(before !== null && before === after, `a refund counted twice: ${before}, then ${after}`);
  });
  await scenario(
    'signedOut',
    async (p) => {
      await read(p, () => T.signIn());
      await until(p, () => T.hub.status === 'choosingUsername');
    },
    (p) => until(p, () => T.hub.status === 'signedOut'),
  );
  await scenario(
    'choosingUsername',
    async (p) => {
      const code = (name) =>
        p.evaluate(
          (username) =>
            T.createProfile(username, false).then(
              () => '',
              (error) => error.code,
            ),
          name,
        );
      assert.equal(await code('parlaypenguin'), 'usernameTaken');
      assert.equal(await code('no spaces'), 'usernameNotAllowed');
      assert.equal(await code('NewKid_99'), '');
      await loaded(p);
      assert.equal(await read(p, () => T.me().username), 'NewKid_99');
    },
    (p) => until(p, () => T.hub.status === 'choosingUsername'),
  );

  // ---- the Firebase source
  page = await openHub('', {standIn: smallHub()});
  await loaded(page);
  await until(page, () => T.hub.chips === 800);
  assert.equal(await page.evaluate(() => T.hub.isSample), false);
  // a game on screen: the server is told, and only until the screen goes
  await page.evaluate(() => (window.release = T.showGame('401')));
  await page.waitForFunction(() => standIn.present.has('watching/401/u1'));
  assert.ok(await page.evaluate(() => standIn.calls.some((call) => call.name === 'openGame')));
  await page.evaluate(() => window.release());
  assert.equal(await page.evaluate(() => standIn.present.size), 0);

  // a moved price is refused with the fresh numbers, shown beside the old, and accepted by the bettor
  await page.evaluate(() => {
    standIn.answers.placeBet = () => ({
      throw: {
        code: 'functions/failed-precondition',
        details: {code: 'oddsChanged', legs: [{marketId: '401:moneyline', side: 'home', line: null, price: -170}]},
      },
    });
    T.toggleSelection('401:moneyline', 'home');
    T.setStake(50);
  });
  await page.evaluate(() => T.placeSlip());
  let moved = await page.evaluate(() => T.slipView());
  assert.equal(moved.phase, 'oddsChanged');
  assert.deepEqual([moved.picks[0].change.price, moved.picks[0].price, moved.needsAccept], [-140, -170, true]);
  await page.evaluate(() => T.acceptChanges());
  moved = await page.evaluate(() => T.slipView());
  assert.ok(moved.canPlace && !moved.picks[0].change, JSON.stringify(moved));

  // a lost connection (the SDK calls a dropped fetch `internal`) keeps the request id, so the retry cannot place twice
  await page.evaluate(() => (standIn.answers.placeBet = () => ({throw: {code: 'functions/internal'}})));
  await page.evaluate(() => T.placeSlip());
  await page.evaluate(() => T.placeSlip());
  const ids = await page.evaluate(() =>
    standIn.calls.filter((call) => call.name === 'placeBet').map((call) => call.input.requestId),
  );
  assert.equal(ids.length, 3);
  assert.equal(ids[1], ids[2]);

  // a live node as the Realtime Database gives it back: keyed lists, no nulls
  const {docs} = smallHub();
  await page.evaluate((board) => {
    const situation = {kind: 'football', possession: 'home', down: 1, distance: 10, yardLine: 25};
    window.release = T.showLive('401');
    standIn.setValue('live/401', {
      game: {...board.games[0], state: 'live', clockLabel: 'Q1 10:00', situation},
      markets: {
        m: {...board.markets[0], id: '401:moneyline:live', phase: 'live', selections: {0: {side: 'home', price: -150}}},
      },
      players: {7: {points: 18}},
    });
  }, docs['boards/nfl']);
  await until(page, () => T.hub.liveMarkets['401']?.length === 1);
  assert.deepEqual(
    await page.evaluate(() => [T.gameById('401').state, T.marketById('401:moneyline:live').selections[0].line]),
    ['live', null],
  );
  const propLeg = {gameId: '401', prop: {playerId: '7', playerName: 'Sam Carter', teamId: '1', stat: 'points'}};
  const live = () =>
    page.evaluate((leg) => [T.gameById('401').situation?.yardLine ?? null, T.statsOf(leg)?.points ?? null], propLeg);
  assert.deepEqual(await live(), [25, 18]);
  // the next look has neither
  await page.evaluate((game) => {
    standIn.setValue('live/401', {game: {...game, state: 'live', clockLabel: 'Halftime'}, markets: {}});
  }, docs['boards/nfl'].games[0]);
  await until(page, () => T.gameById('401').clockLabel === 'Halftime');
  assert.deepEqual(await live(), [null, null]);
  await page.evaluate(() => window.release());

  // the copy kept for next time: a relaunch with nothing from the server still shows it
  await setPace(page, 0.01);
  await page.waitForFunction(() => localStorage.getItem('sports-hub.lastSeen.v1')?.includes('Rival'));
  await page.evaluate(() => sessionStorage.setItem('standInOffline', '1'));
  await page.reload();
  await until(page, () => window.T?.hub?.members);
  assert.deepEqual(await page.evaluate(() => [T.hub.status, T.hub.isStale, T.hub.chips, T.hub.members.length]), [
    'ready',
    true,
    800,
    2,
  ]);
  noErrors(page, 'Firebase source');
  await page.context().close();

  // signed in without a profile: asked for a username, and the server makes the member
  const newcomer = smallHub();
  delete newcomer.docs['members/u1'];
  page = await openHub('', {standIn: newcomer});
  await until(page, () => T.hub.status === 'choosingUsername');
  await page.evaluate(() => {
    standIn.answers.createProfile = ({username}) => {
      const member = {id: 'u1', username, photoUrl: '', tier: 'bronze', joinedAt: Date.now()};
      standIn.set('members/u1', member);
      return member;
    };
    return T.createProfile('Newcomer', false);
  });
  await loaded(page);
  noErrors(page, 'a newcomer');
  console.log('Passed store: sample scenarios, the slip, unseen results, the Firebase source');
} finally {
  await browser.close();
}
