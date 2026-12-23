// Attacks on the rules, in plain Node with a seeded random generator: thousands of weeks of greedy random play against
// prices that move and are often wrong, with retries, corrections and holds. Whatever was accepted, the ledger must add
// up, the limits must hold, and some result must still lose every bet.
import assert from 'node:assert/strict';
import {decideBet} from '../src/model/betting.ts';
import {allInsLeft, boostsLeft, BOOSTS_PER_WEEK, chipsOnGame, isStanding, isUnsettled} from '../src/model/limits.ts';
import {answerOffer, decideHold} from '../src/model/liveHold.ts';
import {MAX_PAYOUT, parlayDecimal, payoutOf} from '../src/model/odds.ts';
import {playWeek} from '../src/model/season.ts';
import {
  bankrollOf,
  closeOutBet,
  gradeLeg,
  ledgerFor,
  settleBet,
  summarizeWeek,
  weeklyBankrollEntry,
} from '../src/model/settlement.ts';
import {
  createRandom,
  HOUR,
  makeContext,
  makeFacts,
  makeGame,
  makeMarket,
  makeSlip,
  NOW,
  WEEK,
} from './support/model.js';

const random = createRandom(20261221);
const {whole, pick, chance} = random;
const anyPrice = () => (chance(0.5) ? whole(100, 400) : -whole(100, 400));

// ---- rounding: never above the exact price, and splitting a stake never pays more
for (let i = 0; i < 20_000; i++) {
  const prices = Array.from({length: whole(1, 6)}, () => (chance(0.5) ? whole(100, 9000) : -whole(100, 9000)));
  const [a, b] = [whole(25, 500), whole(25, 500)];
  assert.ok(payoutOf(a, prices) <= a * parlayDecimal(prices) * (1 + 1e-12), `${a} at ${prices}`);
  assert.ok(payoutOf(a, prices) >= a);
  const together = payoutOf(a + b, prices);
  assert.ok(together === MAX_PAYOUT || payoutOf(a, prices) + payoutOf(b, prices) <= together, 'splitting pays more');
}

// ---- every result a game can have, as far as bets can tell
const LIVE_GAMES = ['g4'];
const BOOSTED = 'g1';
const BOOSTED_WEEK = {...WEEK, boostedGameId: BOOSTED};
const GAME_IDS = ['g1', 'g2', 'g3', ...LIVE_GAMES];
const RESULTS = [];
for (const [homeScore, awayScore] of [
  [45, 0],
  [0, 45],
  [60, 10],
  [10, 60],
  [21, 20],
  [20, 21],
  [24, 0],
  [0, 24],
  [24, 24],
])
  for (const [points, rebounds, assists] of [
    [0, 0, 0],
    [40, 0, 0],
    [0, 20, 20],
    [40, 15, 15],
    [15, 2, 2],
    [28, 0, 0],
    [22, 9, 9],
  ]) {
    const stats = {points, rebounds, assists, threes: Math.floor(points / 3)};
    stats.pointsReboundsAssists = points + rebounds + assists;
    RESULTS.push(makeFacts('', homeScore, awayScore, {league: 'nba', players: {p1: {played: true, stats}}}));
  }

/** all markets of a game at lines and prices nobody would offer together: the attacker always finds a mistake */
function movedMarkets(gameId, at) {
  const more = {at, phase: LIVE_GAMES.includes(gameId) ? 'live' : 'pregame'};
  const number = (from, to) => whole(from, to) + pick([0, 0.5]);
  const two = (a, b) => ({[a]: anyPrice(), [b]: anyPrice()});
  return [
    makeMarket(gameId, 'moneyline', null, two('home', 'away'), more),
    makeMarket(gameId, 'spread', number(-14, 14), two('home', 'away'), more),
    makeMarket(gameId, 'total', number(35, 55), two('over', 'under'), more),
    makeMarket(gameId, 'playerProp', number(17, 27), two('over', 'under'), {...more, stat: 'points'}),
    makeMarket(gameId, 'playerProp', number(24, 38), two('over', 'under'), {...more, stat: 'pointsReboundsAssists'}),
    makeMarket(gameId, 'playerProp', number(3, 8), {over: anyPrice()}, {...more, stat: 'threes'}),
  ];
}

function playRandomWeek() {
  const games = GAME_IDS.map((id) =>
    makeGame(id, LIVE_GAMES.includes(id) ? {league: 'nba', state: 'live', startsAt: NOW - HOUR} : {league: 'nba'}),
  );
  const ledger = [weeklyBankrollEntry('ana', WEEK.id, NOW)];
  const bets = new Map();
  let now = NOW;
  const bankroll = () => bankrollOf(ledger, 'ana', WEEK.id);
  const save = (bet) => {
    bets.set(bet.id, bet);
    ledger.push(...ledgerFor(bet, ledger, now));
    assert.deepEqual(ledgerFor(bet, ledger, now), [], 'writing the ledger twice adds nothing');
  };
  for (let i = whole(3, 40); i > 0; i--) {
    now += whole(1, 60) * 1000;
    const markets = GAME_IDS.flatMap((id) => movedMarkets(id, now));
    const legCount = chance(0.6) ? 1 : whole(2, 4);
    // now and then a same game parlay
    const oneGame = legCount === 2 && chance(0.5) ? pick(GAME_IDS) : null;
    const offered = oneGame ? markets.filter(({gameId}) => gameId === oneGame) : markets;
    const picks = Array.from({length: legCount}, () => {
      const market = pick(offered);
      return [market, pick(market.selections).side];
    });
    const chips = bankroll();
    const isAllIn = chance(0.05);
    const stake = isAllIn && chance(0.8) ? chips : pick([25, 26, 49, 100, 250, chips, whole(-5, 2000)]);
    const slip = makeSlip(picks, {stake, isAllIn, useBoost: chance(0.4), seenSameGamePrice: -100_000});
    const weekBets = [...bets.values()];
    const decision = decideBet(slip, makeContext({week: BOOSTED_WEEK, now, markets, games, weekBets, bankroll: chips}));
    if (decision.ok) save(decision.bet);
    for (const bet of [...bets.values()]) {
      if (bet.status === 'pending') {
        const later = now + whole(0, 40) * 1000;
        save(
          decideHold(
            bet,
            chance(0.5)
              ? markets.map((m) => ({...m, checkedAt: later}))
              : GAME_IDS.flatMap((id) => movedMarkets(id, later)),
            later,
          ),
        );
      } else if (bet.status === 'oddsChanged') save(answerOffer(bet, chance(0.7), WEEK, now));
    }
    assert.ok(bankroll() >= 0, 'chips below zero');
  }
  return {bets, ledger, save, bankroll};
}

let accepted = 0;
let holds = 0;
let corrections = 0;
let extraBoosts = 0;
let sameGames = 0;
for (let round = 0; round < 1500; round++) {
  const {bets, ledger, save, bankroll} = playRandomWeek();
  for (const bet of bets.values()) {
    holds += bet.legs.some((leg) => leg.phase === 'live') ? 1 : 0;
    if (isUnsettled(bet) && bet.status !== 'open') save(closeOutBet(bet, NOW + 90 * HOUR));
  }
  const standing = [...bets.values()].filter((bet) => isStanding(bet) && !bet.isPractice);
  accepted += standing.length;
  sameGames += standing.filter((bet) => bet.sameGamePrice !== undefined).length;

  // the limits held, whatever the order
  for (const id of GAME_IDS) {
    const {all, live} = chipsOnGame(standing, id);
    assert.ok(all <= 250 && live <= 100, `${all} chips on one game, ${live} live`);
  }
  assert.ok(standing.filter((bet) => bet.isAllIn).length <= 1 && allInsLeft(standing) >= 0);
  const boosted = standing.filter((bet) => bet.boostPercent > 0);
  const boostedElsewhere = boosted.filter((bet) => bet.legs[0].gameId !== BOOSTED);
  assert.ok(boosted.length <= BOOSTS_PER_WEEK + 1 && boostedElsewhere.length <= BOOSTS_PER_WEEK, 'too many boosts');
  assert.ok(boostsLeft(standing, BOOSTED) >= 0);
  if (boosted.length > BOOSTS_PER_WEEK) extraBoosts++;
  for (const bet of boosted) assert.ok(bet.legs.length === 1 && bet.legs[0].price <= 200);

  // no sure thing: each game has a result that loses every leg on it, so all bets can lose together
  const worst = GAME_IDS.map((id) => {
    const legs = standing.flatMap((bet) => bet.legs).filter((leg) => leg.gameId === id);
    const result = RESULTS.find((facts) => legs.every((leg) => gradeLeg(leg, facts) === 'lost'));
    assert.ok(result, `a sure thing: ${JSON.stringify(legs.map((leg) => [leg.label, leg.price]))}`);
    return {...result, id};
  });
  const staked = standing.reduce((sum, bet) => sum + bet.stake, 0);
  assert.equal(ledgerTotalAfter(standing, worst), 1000 - staked);

  // settle game by game, in pieces, again, and with corrected scores
  let facts = [];
  for (const id of GAME_IDS) {
    facts = [...facts, {...pick(RESULTS), id}];
    if (chance(0.2)) facts = facts.map((game) => (game.id === id ? {...game, state: 'postponed'} : game));
    for (const bet of [...bets.values()]) save(settleBet(bet, facts, NOW + 90 * HOUR));
    if (chance(0.3)) {
      corrections++;
      facts = facts.map((game) => (game.state === 'final' && chance(0.5) ? {...pick(RESULTS), id: game.id} : game));
      for (const bet of [...bets.values()]) save(settleBet(bet, facts, NOW + 91 * HOUR));
    }
  }
  const before = ledger.length;
  for (const bet of [...bets.values()]) {
    assert.equal(settleBet(bet, facts, NOW + 99 * HOUR), bet, 'settling twice changes a bet');
    save(bet);
  }
  assert.equal(ledger.length, before, 'settling twice writes to the ledger');
  assert.equal(new Set(ledger.map((entry) => entry.id)).size, ledger.length, 'two entries with one id');

  // the ledger says exactly what the bets say, and practice bets say nothing
  const all = [...bets.values()].filter((bet) => !bet.isPractice);
  const gain = all.reduce((sum, bet) => {
    if (bet.status === 'won') return sum + bet.payout - bet.stake;
    return bet.status === 'lost' ? sum - bet.stake : sum;
  }, 0);
  assert.equal(bankroll(), 1000 + gain, 'chips from nowhere');
  const week = summarizeWeek('ana', WEEK.id, WEEK.bettingClosesAt, [...bets.values()], ledger);
  assert.equal(week.profit, gain);
}
function ledgerTotalAfter(bets, facts) {
  const ledger = [weeklyBankrollEntry('ana', WEEK.id, NOW)];
  for (const bet of bets) ledger.push(...ledgerFor(settleBet(bet, facts, NOW), [], NOW));
  return bankrollOf(ledger, 'ana', WEEK.id);
}
assert.ok(accepted > 5000 && holds > 1000, `the attack got ${accepted} bets and ${holds} holds in`);
assert.ok(sameGames > 100, `the attack got ${sameGames} same game parlays in`);
assert.ok(extraBoosts > 20, `the boosted game's extra boost was used ${extraBoosts} times`);

// ---- a short week never beats sitting out, and sitting out never beats 40%
for (let i = 0; i < 3000; i++) {
  const summaries = Array.from({length: whole(2, 20)}, (_, id) => {
    const settledBets = whole(0, 8);
    return {
      memberId: 'm' + id,
      settledBets,
      countingChips: settledBets * whole(25, 250),
      profit: settledBets ? whole(-1000, 1500) : 0,
    };
  });
  for (const {wins, losses, ties, isCounted} of playWeek('w1', summaries))
    assert.ok(isCounted || wins + ties / 2 <= 0.4 * (wins + losses + ties) + 1e-9);
}

console.log(`Passed model-adversary: ${accepted} bets, ${holds} holds, ${corrections} corrected scores`);
