// Odds, bet slips, live holds and settlement, case by case, in plain Node. Random play is in model-adversary.js.
import assert from 'node:assert/strict';
import {canFade, decideBet, oppositeSelection} from '../src/model/betting.ts';
import {closestGames} from '../src/model/featured.ts';
import {feedItemsFor, pickInNews, sharedBetItem} from '../src/model/feed.ts';
import {feedStories} from '../src/model/feedStories.ts';
import {followRecords, seasonFollowRecord, timesTailedIn} from '../src/model/follows.ts';
import {areOpposite, boostsLeft, boostsLeftOn, isGameBoostLeft, roomOnGame} from '../src/model/limits.ts';
import {answerOffer, decideHold, isPastPosted} from '../src/model/liveHold.ts';
import * as odds from '../src/model/odds.ts';
import * as settlement from '../src/model/settlement.ts';
import {legMarginNow, pointsToGoOver} from '../src/model/standing.ts';
import {publicCopy} from '../src/model/visibility.ts';
import {HOUR, makeContext, makeFacts, makeGame, makeMarket, makeSlip, mustBet, NOW, WEEK} from './support/model.js';

const {bankrollOf, closeOutBet, gradeLeg, ledgerFor, settleBet, voidLegs} = settlement;
let cases = 0;
const same = (actual, expected, what) => (cases++, assert.deepEqual(actual, expected, what));

// ---- payouts, worked out by hand
for (const [stake, prices, boost, payout] of [
  [100, [150], 0, 250],
  [110, [-110], 0, 210],
  [100, [-110], 0, 190], // 90.91
  [25, [-110], 0, 47], // 22.73
  [25, [-5000], 0, 25], // half a chip: nothing, never a free one
  [50, [-110, -110], 0, 182], // 50 x 3.6446
  [100, [-110, -110, -110], 0, 695], // 100 x 6.9579
  [25, [100, 200, 300], 0, 600],
  [100, [200], 30, 360], // 200 + 60
  [200, [100], 30, 430], // 200, and 30 on the first 100
  [25, [-110], 30, 54], // 22.73 x 1.3 = 29.55
  [77, [], 0, 77],
  [250, [9900, 9900, 9900, 9900], 0, odds.MAX_PAYOUT],
])
  same(odds.payoutOf(stake, prices, boost), payout, `${stake} at ${prices} boost ${boost}`);
same(odds.parlayPrice([-110, -110]), 264);
same(
  [-110, 150, 100, -300].map((price) => odds.toAmerican(odds.toDecimal(price))),
  [-110, 150, 100, -300],
);
same([150, -110].map(odds.formatPrice), ['+150', '-110']);
same([3.5, -7, 0].map(odds.formatSpread), ['+3.5', '-7', 'PK']);
same(odds.isSameOrBetterPrice(-105, -110) && odds.isSameOrBetterPrice(100, -105), true);
same(odds.isSameOrBetterPrice(-115, -110), false);
same([99, 0, -50, NaN, 110.5, '110', 1e9].map(odds.isValidPrice), Array(7).fill(false));
same(odds.fairChance(-110, -110), 0.5);
// ---- the closest games: near even, soon, not started, in the order they start
{
  const slate = [
    ['tomorrow', 24, -110, -110],
    ['tonight', 3, -130, 110],
    ['runaway', 2, -300, 240],
    ['nextWeek', 72, -110, -110],
    ['underway', -1, -110, -110],
    ['noPrice', 4],
  ];
  const games = slate.map(([id, hours]) => makeGame(id, {startsAt: NOW + hours * HOUR}));
  const markets = slate
    .filter(([, , home]) => home)
    .map(([id, , home, away]) => makeMarket(id, 'moneyline', null, {home, away}));
  const ids = (someMarkets, someGames = games) => closestGames(someGames, someMarkets, NOW).map(({id}) => id);
  same(ids(markets), ['tonight', 'tomorrow'], 'near even and soon');
  same(ids(markets.map((market) => ({...market, status: 'closed'}))), [], 'a closed line features nothing');
  // more than fit: the least even one goes, though it starts first
  const prices = [-125, -110, -112, -114, -116, -118];
  const many = prices.map((_, index) => makeGame(`g${index}`, {startsAt: NOW + (index + 1) * HOUR}));
  const manyMarkets = prices.map((home, index) => makeMarket(`g${index}`, 'moneyline', null, {home, away: -110}));
  same(ids(manyMarkets, many), ['g1', 'g2', 'g3', 'g4', 'g5'], 'the closest five');
}
for (const bad of [-1, 2.5, NaN, Infinity]) assert.throws(() => odds.payoutOf(bad, [100]));

// ---- slips
const g1 = makeGame('g1');
const g2 = makeGame('g2');
const live = makeGame('g3', {state: 'live', startsAt: NOW - HOUR, homeScore: 7, awayScore: 0});
const games = [g1, g2, live];
const spread = makeMarket('g1', 'spread', -3.5, {home: -110, away: -110});
const winner = makeMarket('g1', 'moneyline', null, {home: -180, away: 155});
const total = makeMarket('g1', 'total', 47.5, {over: -110, under: -110});
const points = makeMarket('g1', 'playerProp', 24.5, {over: -115, under: -105}, {stat: 'points'});
const combined = makeMarket('g1', 'playerProp', 38.5, {over: -115, under: -105}, {stat: 'pointsReboundsAssists'});
const overOnly = makeMarket('g1', 'playerProp', 60.5, {over: -115}, {stat: 'receivingYards'});
const touchdown = makeMarket('g1', 'playerProp', null, {yes: 140}, {stat: 'anytimeTouchdown'});
const other = makeMarket('g2', 'moneyline', null, {home: 210, away: -250});
const liveSpread = makeMarket('g3', 'spread', -6.5, {home: -110, away: -110}, {phase: 'live'});
const liveWinner = makeMarket('g3', 'moneyline', null, {home: 190, away: -230}, {phase: 'live'});
const markets = [spread, winner, total, points, combined, overOnly, touchdown, other, liveSpread, liveWinner];
const base = makeContext({markets, games});
const codeOf = (slip, more = {}) => {
  const decision = decideBet(slip, {...base, ...more});
  return decision.ok ? 'ok' : decision.code;
};
const homeBet = mustBet(makeSlip([[spread, 'home']]), base);
same(
  [homeBet.status, homeBet.payout, homeBet.legs[0].label, homeBet.legs[0].gameLabel, homeBet.acceptedAt],
  ['open', 190, 'Chiefs -3.5', 'NE @ KC', NOW],
);
const swap = (market, change) => ({markets: markets.map((m) => (m === market ? {...m, ...change} : m))});
const swapGame = (game, change) => ({games: games.map((g) => (g === game ? {...g, ...change} : g))});
const one = (market, side, more) => makeSlip([[market, side]], more);
const withBets = (...slips) => {
  const weekBets = [];
  for (const slip of slips) weekBets.push(mustBet(slip, {...base, weekBets}));
  return {weekBets};
};
for (const [expected, slip, more, what] of [
  ['ok', one(spread, 'home'), {}, 'a single'],
  ['ok', one(overOnly, 'over'), {}, 'a prop priced one way'],
  ['ok', one(touchdown, 'yes'), {}, 'a touchdown'],
  ['noOtherSide', one(overOnly, 'under'), {}, 'the side nobody prices'],
  ['noOtherSide', one(touchdown, 'under'), {}, 'against a touchdown'],
  ['marketSuspended', one(spread, 'home'), swap(spread, {status: 'suspended'}), 'suspended'],
  ['marketSuspended', one(spread, 'away'), swap(spread, {selections: [spread.selections[0]]}), 'a side gone missing'],
  ['marketClosed', one(spread, 'home'), swap(spread, {status: 'closed'}), 'closed'],
  ['marketClosed', one(spread, 'home'), swapGame(g1, {state: 'live'}), 'a pregame price during the game'],
  ['marketClosed', one(spread, 'home'), swapGame(g1, {startsAt: NOW}), 'a pregame price at the start'],
  ['marketClosed', one(spread, 'home'), swapGame(g1, {startsAt: WEEK.finalizesAt}), 'a game of next week'],
  ['marketClosed', one(liveSpread, 'home', {stake: 25}), swapGame(live, {state: 'final'}), 'live after the end'],
  ['oddsChanged', one(spread, 'home'), swap(spread, {selections: [{...spread.selections[0], price: -115}]}), 'worse'],
  ['ok', one(spread, 'home'), swap(spread, {selections: [{...spread.selections[0], price: -105}]}), 'better'],
  ['oddsChanged', one(spread, 'home'), swap(spread, {selections: [{...spread.selections[0], line: -3}]}), 'line'],
  ['notEnoughChips', one(spread, 'home'), {bankroll: 99}, 'too poor'],
  ['stakeTooSmall', one(spread, 'home', {stake: 24}), {}, 'small'],
  ['stakeTooSmall', one(spread, 'home', {stake: 50.5}), {}, 'half chips'],
  ['stakeTooSmall', one(spread, 'home', {stake: -100}), {}, 'negative'],
  ['stakeTooSmall', one(spread, 'home', {stake: NaN}), {}, 'not a number'],
  ['gameLimit', one(spread, 'home', {stake: 251}), {}, 'over 250'],
  ['gameLimit', one(total, 'over', {stake: 151}), withBets(one(spread, 'home')), 'over 250 in two bets'],
  ['ok', one(total, 'over', {stake: 150}), withBets(one(spread, 'home')), 'exactly 250 in two bets'],
  ['liveGameLimit', one(liveSpread, 'home', {stake: 101}), {}, 'over 100 live'],
  ['liveGameLimit', one(liveSpread, 'home', {stake: 1000, isAllIn: true}), {}, 'an All In live is still live'],
  ['bothSides', one(spread, 'away'), withBets(one(spread, 'home')), 'both sides'],
  ['bothSides', one(winner, 'away'), withBets(one(spread, 'home')), 'spread against moneyline'],
  [
    'bothSides',
    one(spread, 'away'),
    withBets(
      makeSlip([
        [winner, 'home'],
        [other, 'home'],
      ]),
    ),
    'against a parlay leg',
  ],
  [
    'bothSides',
    makeSlip([
      [total, 'under'],
      [other, 'home'],
    ]),
    withBets(one(total, 'over')),
    'inside a parlay',
  ],
  ['bothSides', one(combined, 'over'), withBets(one(points, 'under')), 'points against points + rebounds + assists'],
  ['ok', one(total, 'under'), withBets(one(spread, 'home')), 'different questions'],
  [
    'sameGameParlay',
    makeSlip([
      [spread, 'home'],
      [total, 'over'],
    ]),
    {},
    'one game twice',
  ],
  ['tooManyLegs', makeSlip([]), {}, 'nothing'],
  ['tooManyLegs', makeSlip(Array(7).fill([spread, 'home'])), {}, 'seven'],
  ['ok', one(spread, 'home', {useBoost: true}), {}, 'a boost'],
  ['noBoostsLeft', one(other, 'home', {useBoost: true}), {}, 'a boost at +210'],
  [
    'noBoostsLeft',
    makeSlip(
      [
        [spread, 'home'],
        [other, 'away'],
      ],
      {useBoost: true},
    ),
    {},
    'a boosted parlay',
  ],
  [
    'noBoostsLeft',
    one(other, 'away', {useBoost: true}),
    withBets(...Array.from({length: 3}, () => one(spread, 'home', {useBoost: true, stake: 50}))),
    'a fourth boost',
  ],
  ['ok', one(spread, 'home', {isAllIn: true, stake: 1000}), {}, 'all in'],
  ['notEnoughChips', one(spread, 'home', {isAllIn: true, stake: 900}), {}, 'all in with chips kept back'],
  [
    'allInUsed',
    one(other, 'home', {isAllIn: true, stake: 400}),
    {bankroll: 400, ...withBets(one(spread, 'home', {isAllIn: true, stake: 1000}))},
    'a second all in',
  ],
  ['bettingClosed', one(spread, 'home'), {now: WEEK.bettingClosesAt}, 'at the close'],
  ['bettingClosed', one(spread, 'home'), {week: {...WEEK, status: 'final'}}, 'a finished week'],
])
  same(codeOf(slip, more), expected, what);
assert.throws(() => decideBet({...one(spread, 'home'), requestId: 'x:stake/..'}, base));

// practice: only once out of chips with nothing pending, on limits of its own
const lostAll = {...homeBet, stake: 1000, isAllIn: true, status: 'lost'};
same(codeOf(one(spread, 'home'), {bankroll: 0, weekBets: [{...lostAll, status: 'open'}]}), 'notEnoughChips');
const practice = mustBet(one(spread, 'away'), {...base, bankroll: 10, weekBets: [lostAll]});
same([practice.isPractice, ledgerFor(practice, [], NOW)], [true, []]);
// the room left on a game is what the rules would still take, to the chip
{
  const none = [];
  same([roomOnGame(none, 'g1', false), roomOnGame(none, 'g1', true)], [250, 100]);
  const first = mustBet(one(spread, 'home', {stake: 150}), base);
  const more = {...base, weekBets: [first]};
  const left = roomOnGame([first], first.legs[0].gameId, false);
  same(left, 100);
  same(decideBet(one(spread, 'home', {stake: left}), more).ok, true);
  same(decideBet(one(spread, 'home', {stake: left + 1}), more).code, 'gameLimit');
}

// the week's boosted game takes one boost more than the three, used first and only there
{
  const boostedWeek = {...WEEK, boostedGameId: g1.id};
  const elsewhere = makeGame('elsewhere');
  const away = makeMarket('elsewhere', 'spread', -3.5, {home: -110, away: -110});
  const boost = (market) => one(market, 'home', {useBoost: true, stake: 50});
  const place = (weekBets, market, week = boostedWeek) =>
    decideBet(boost(market), makeContext({week, weekBets, games: [g1, elsewhere], markets: [spread, away]}));
  const fill = (...markets) =>
    markets.reduce((bets, market) => {
      const decision = place(bets, market);
      assert.ok(decision.ok, decision.code);
      return [...bets, decision.bet];
    }, []);
  const threeAway = fill(away, away, away);
  same(place(threeAway, away).code, 'noBoostsLeft', 'three on any game');
  assert.ok(place(threeAway, spread).ok, 'and the extra one on the boosted game');
  same(place(threeAway, spread, WEEK).code, 'noBoostsLeft', 'no boosted game, no extra');
  same(place(fill(away, away, away, spread), spread).code, 'noBoostsLeft', 'only one extra');
  same(place(fill(spread, away, away, away), away).code, 'noBoostsLeft', 'the order does not matter');
  const four = fill(spread, spread, spread, spread);
  same([boostsLeft(four, g1.id), isGameBoostLeft(four, g1.id)], [0, false]);
  const called = four.map((bet) => ({...bet, status: 'void'}));
  same([boostsLeft(called, g1.id), isGameBoostLeft(called, g1.id)], [3, true], 'a void gives it back');
  same(boostsLeftOn('elsewhere', [], g1.id), 3);
  same(boostsLeftOn(g1.id, [], g1.id), 4);
  // everything else about a boost stays: singles, +200 or shorter
  same(decideBet(one(other, 'home', {useBoost: true}), {...base, week: boostedWeek}).code, 'noBoostsLeft');
}
same(codeOf(one(spread, 'home', {useBoost: true}), {bankroll: 0, weekBets: [lostAll]}), 'noBoostsLeft');

// tails and fades
const followed = {bet: {...homeBet, memberId: 'ben', id: 'ben.request-0', isShared: true}, games};
const followerIds = (slip, more = {}) => {
  const {tailedBetId, fadedBetId} = mustBet(slip, {...base, followed, ...more});
  return [tailedBetId, fadedBetId];
};
same(oppositeSelection(spread, 'home').side, 'away');
same(
  [canFade(homeBet, spread), canFade(homeBet, overOnly), canFade({...homeBet, legs: [1, 2]}, spread)],
  [true, false, false],
);
same(followerIds(one(spread, 'home', {tailedBetId: 'ben.request-0'})), ['ben.request-0', null], 'tail');
same(followerIds(one(spread, 'away', {fadedBetId: 'ben.request-0'})), [null, 'ben.request-0'], 'fade');
same(followerIds(one(spread, 'home', {fadedBetId: 'ben.request-0'})), [null, null], 'not really a fade');
const hidden = {followed: {...followed, bet: {...followed.bet, isShared: false}}};
same(followerIds(one(spread, 'home', {tailedBetId: 'ben.request-0'}), hidden), [null, null], 'a hidden bet');

// ---- live hold
const pending = mustBet(one(liveSpread, 'home'), base);
same([pending.status, pending.acceptedAt], ['pending', null]);
const fresh = (changes, at = NOW + 30_000, more = {}) => [
  {...liveSpread, checkedAt: at, selections: [{...liveSpread.selections[0], ...changes}], ...more},
];
const held = (list, after = 30_000, bet = pending) => decideHold(bet, list, NOW + after);
same(held(fresh({}), 29_999) === pending, true, 'too early');
same(held(fresh({}, NOW + 29_999)) === pending, true, 'a price from inside the hold');
same(held(fresh({})).status, 'open');
same([held(fresh({price: 105})).payout, held(fresh({price: 105})).legs[0].price], [205, 105], 'a better price');
same(held(fresh({}, undefined, {status: 'suspended'})).status, 'rejected');
same(held([]).status, 'rejected');
same(held([liveSpread], 200_000).status, 'rejected', 'no fresh price for too long');
const changed = held(fresh({line: -7.5, price: -105}));
same([changed.status, changed.offeredPrice, changed.offer.legs], ['oddsChanged', -105, [{line: -7.5, price: -105}]]);
same(answerOffer(changed, false, WEEK, NOW + 31_000).status, 'rejected');
same(answerOffer(changed, true, WEEK, NOW + 60_000).status, 'rejected', 'answered too late');
const accepted = answerOffer(changed, true, WEEK, NOW + 40_000);
same([accepted.status, accepted.legs[0].label, accepted.placedAt], ['pending', 'Chiefs -7.5', NOW + 40_000]);
same(decideHold(accepted, fresh({line: -7.5, price: -105}, NOW + 59_999), NOW + 59_999), accepted, 'second hold');
same(decideHold(accepted, fresh({line: -7.5, price: -105}, NOW + 60_000), NOW + 60_000).status, 'open');
const boosted = mustBet(one(liveWinner, 'home', {useBoost: true}), base);
const drifted = {...liveWinner, checkedAt: NOW + 30_000, selections: [{...liveWinner.selections[0], price: 900}]};
same(decideHold(boosted, [drifted], NOW + 30_000).payout, 360, 'a boost stops at +200');
const lie = mustBet(
  {...one(liveSpread, 'home'), legs: [{...one(liveSpread, 'home').legs[0], seenPrice: 90_000}]},
  base,
);
same(held(fresh({}), 30_000, lie).status, 'oddsChanged', 'a made-up price is never honored');

const timing = {placedAt: NOW, acceptedAt: NOW + 30_000};
const [liveLeg] = pending.legs;
for (const [expected, scores, moves, leg, what] of [
  [true, [NOW - 5_000], [], liveLeg, 'after a score the line missed'],
  [false, [NOW - 5_000], [NOW + 12_000], liveLeg, 'the line caught up in the hold'],
  [true, [NOW - 5_000], [NOW - 4_000, NOW + 40_000], liveLeg, 'moves too soon and too late'],
  [false, [NOW + 1_000], [], liveLeg, 'bet before the score'],
  [false, [NOW - 200_000], [], liveLeg, 'long ago'],
  [false, [NOW - 20_000], [], {...liveLeg, league: 'nba'}, 'a basket'],
  [false, [NOW - 5_000], [], homeBet.legs[0], 'a pregame leg'],
  [false, [NOW - 10_000], [NOW - 3_000], {...liveLeg, league: 'nba'}, 'a basket the line had noticed before the tap'],
  [false, [NOW - 10_000], [NOW - 4_000], {...liveLeg, league: 'ncaab'}, 'and in college'],
  [true, [NOW - 10_000], [NOW - 8_000], {...liveLeg, league: 'nba'}, 'a move too soon to be about the basket'],
  [true, [NOW - 10_000], [NOW - 3_000], liveLeg, 'a move too soon to be about the touchdown'],
])
  same(isPastPosted(timing, leg, scores, moves), expected, what);

// ---- grading
const legOn = (market, side) => mustBet(one(market, side, {stake: 25}), base).legs[0];
const player = (stats, played = true) => ({players: {p1: {played, stats}}});
const wholeSpread = {...legOn(spread, 'home'), line: -3};
for (const [expected, leg, facts] of [
  ['won', legOn(spread, 'home'), makeFacts('g1', 24, 20)],
  ['lost', legOn(spread, 'home'), makeFacts('g1', 23, 20)],
  ['won', legOn(spread, 'away'), makeFacts('g1', 23, 20)],
  ['push', wholeSpread, makeFacts('g1', 23, 20)],
  ['push', legOn(winner, 'home'), makeFacts('g1', 20, 20)],
  ['won', legOn(total, 'over'), makeFacts('g1', 28, 20)],
  ['won', legOn(total, 'under'), makeFacts('g1', 27, 20)],
  ['open', legOn(spread, 'home'), makeFacts('g1', 24, 0, {state: 'live'})],
  ['void', legOn(spread, 'home'), makeFacts('g1', null, null, {state: 'canceled'})],
  ['won', legOn(points, 'over'), makeFacts('g1', 1, 0, player({points: 25}))],
  ['lost', legOn(points, 'under'), makeFacts('g1', 1, 0, player({points: 25}))],
  ['void', legOn(points, 'under'), makeFacts('g1', 1, 0, player({}, false))],
  ['open', legOn(points, 'under'), makeFacts('g1', 1, 0, player({}))], // unknown is not zero
  ['open', legOn(points, 'over'), makeFacts('g1', 1, 0)], // no box score yet
  ['won', legOn(overOnly, 'over'), makeFacts('g1', 1, 0, player({receivingYards: 61}))],
  ['won', legOn(touchdown, 'yes'), makeFacts('g1', 1, 0, player({anytimeTouchdown: 1}))],
  ['lost', legOn(touchdown, 'yes'), makeFacts('g1', 1, 0, player({anytimeTouchdown: 0}))],
  ['open', legOn(touchdown, 'yes'), makeFacts('g1', 1, 0, {players: {}})], // football: not listed, roster not read
  ['lost', legOn(touchdown, 'yes'), makeFacts('g1', 1, 0, {players: {}, didNotPlay: []})], // played, did nothing
  ['void', legOn(touchdown, 'yes'), makeFacts('g1', 1, 0, {players: {}, didNotPlay: ['p1']})],
  ['void', legOn(points, 'over'), makeFacts('g1', 1, 0, {league: 'nba', players: {}})],
])
  same(gradeLeg(leg, facts), expected, `${leg.label} ${JSON.stringify(facts)}`);

// ---- baseball: a game cut short, and who started
const strikeouts = (side, line, phase = 'pregame') => ({
  ...{marketKind: 'playerProp', side, line, phase, label: `strikeouts ${side} ${line}`},
  prop: {playerId: 'p1', playerName: 'Sam Carter', teamId: '1', stat: 'strikeouts'},
});
const inShort = (home, away, more = {}) => makeFacts('g1', home, away, {league: 'mlb', isShortened: true, ...more});
const pitcher = (count, more = {}) => ({
  players: {p1: {played: true, stats: {strikeouts: count}, isStarter: true, ...more}},
});
const lineOf = (marketKind, side, line = null) => ({marketKind, side, line, prop: null, label: marketKind + side});
for (const [expected, leg, facts] of [
  ['won', lineOf('moneyline', 'home'), inShort(5, 2)],
  ['lost', lineOf('moneyline', 'away'), inShort(5, 2)],
  ['void', lineOf('spread', 'home', -1.5), inShort(9, 0)],
  ['void', lineOf('spread', 'away', 1.5), inShort(9, 0)],
  ['won', lineOf('total', 'over', 6.5), inShort(5, 2)],
  ['lost', lineOf('total', 'under', 6.5), inShort(5, 2)],
  ['void', lineOf('total', 'over', 7), inShort(5, 2)],
  ['void', lineOf('total', 'under', 7), inShort(5, 2)],
  ['void', lineOf('total', 'over', 7.5), inShort(5, 2)],
  ['void', lineOf('total', 'under', 7.5), inShort(5, 2)],
  ['won', strikeouts('over', 5.5), inShort(5, 2, pitcher(6))],
  ['won', strikeouts('yes', 6), inShort(5, 2, pitcher(6))],
  ['lost', strikeouts('under', 5.5), inShort(5, 2, pitcher(6))],
  ['void', strikeouts('under', 6.5), inShort(5, 2, pitcher(6, {isOut: false}))],
  ['void', strikeouts('over', 6.5), inShort(5, 2, pitcher(6))],
  ['won', strikeouts('under', 6.5), inShort(5, 2, pitcher(6, {isOut: true}))],
  ['lost', strikeouts('over', 6.5), inShort(5, 2, pitcher(6, {isOut: true}))],
  ['open', strikeouts('over', 6.5), inShort(5, 2)],
  // nine innings: only who started matters, and only for a bet from before the start
  ['won', strikeouts('under', 6.5), inShort(5, 2, {...pitcher(6), isShortened: undefined})],
  ['void', strikeouts('over', 0.5), inShort(5, 2, {...pitcher(6, {isStarter: false}), isShortened: undefined})],
  ['won', strikeouts('over', 0.5, 'live'), inShort(5, 2, {...pitcher(6, {isStarter: false}), isShortened: undefined})],
  ['won', strikeouts('over', 0.5), inShort(5, 2, {...pitcher(6, {isStarter: undefined}), isShortened: undefined})],
])
  same(gradeLeg(leg, facts), expected, `${leg.label} ${JSON.stringify(facts)}`);

// ---- settling and the ledger
const settled = (bet, ...facts) => settleBet(bet, facts, NOW + 48 * HOUR);
const parlay = mustBet(
  makeSlip([
    [wholeMarket(), 'home'],
    [other, 'home'],
  ]),
  {
    ...base,
    markets: [wholeMarket(), other],
  },
);
function wholeMarket() {
  return makeMarket('g1', 'spread', -3, {home: -110, away: -110});
}
const upset = makeFacts('g2', 10, 7);
const push = makeFacts('g1', 23, 20);
for (const [facts, status, payout] of [
  [[push, upset], 'won', 310], // the push drops out: 100 at +210
  [[makeFacts('g1', 0, 0, {state: 'canceled'}), upset], 'won', 310],
  [[makeFacts('g1', 30, 20), upset], 'won', 591], // 100 x 1.909 x 3.1
  [[push, makeFacts('g2', 7, 7)], 'push', 100],
  [[makeFacts('g1', 0, 3)], 'lost', 591], // lost without waiting for the other game
  [[makeFacts('g1', 30, 20)], 'open', 591],
]) {
  const result = settled(parlay, ...facts);
  same([result.status, result.payout], [status, payout], JSON.stringify(facts));
}
{
  const late = settlement.voidPastPostedLegs(parlay, ['g1'], NOW);
  same(
    [late.status, late.legs.map((one) => [one.result, one.isPastPosted])],
    [
      'open',
      [
        ['void', true],
        ['open', undefined],
      ],
    ],
  );
  same(settlement.voidPastPostedLegs(late, ['g1'], NOW + 1), late, 'once');
}
const allVoid = voidLegs(parlay, ['g1', 'g2'], NOW);
same([allVoid.status, settled(allVoid, push, upset) === allVoid], ['void', true], 'a void is final');
same([closeOutBet(parlay, NOW).status, closeOutBet(pending, NOW).status], ['void', 'rejected']);

const ledger = [settlement.weeklyBankrollEntry('ana', WEEK.id, NOW)];
const write = (bet) => {
  const added = ledgerFor(bet, ledger, NOW);
  ledger.push(...added);
  return [
    added.map((entry) => [entry.id.split(':').slice(1).join(':'), entry.kind, entry.chips]),
    bankrollOf(ledger, 'ana', WEEK.id),
  ];
};
same(write(homeBet), [[['stake', 'stake', -100]], 900]);
same(write(homeBet), [[], 900], 'a retry');
const won = settled(homeBet, makeFacts('g1', 30, 20));
same(write(won), [[['payout', 'payout', 190]], 1090]);
same(settled(won, makeFacts('g1', 30, 20)) === won && write(won), [[], 1090], 'settling twice');
const corrected = settled(won, makeFacts('g1', 23, 20));
same(write(corrected), [[['correction:1', 'correction', -190]], 900], 'the score was corrected');
same(write(settled(corrected, makeFacts('g1', 30, 20))), [[['correction:2', 'correction', 190]], 1090], 'and back');
same(bankrollOf([...ledger, ...ledger], 'ana', WEEK.id), 1090, 'entries given twice');

// ---- what others see, and the feed
const started = [{...g1, state: 'live'}];
same(publicCopy(homeBet, WEEK, games, NOW), null);
same([publicCopy(homeBet, WEEK, started, NOW).stake, publicCopy(homeBet, WEEK, started, NOW).payout], [null, null]);
same(publicCopy(parlay, WEEK, started, NOW), null, 'one leg of two started');
same(publicCopy({...homeBet, isShared: true}, WEEK, games, NOW).stake, null);
same(publicCopy(won, WEEK, games, WEEK.bettingClosesAt).stake, 100);
same(publicCopy({...pending, isShared: true}, WEEK, [live], NOW), null, 'in its hold');
const secret = publicCopy({...homeBet, isShared: true, isAllIn: true, isPractice: true}, WEEK, games, NOW);
same([secret.isAllIn, secret.isPractice], [null, null], 'an All In or a practice bet tells what is left');
const kinds = (bet, facts, more = {}) =>
  feedItemsFor(bet, {facts, bankroll: 500, weekBets: [bet], at: NOW, isClosed: true, ...more}).map((item) => item.kind);
const lostBy1 = [makeFacts('g1', 23, 20)];
const lost = settled(homeBet, ...lostBy1);
same(kinds(won, []), [], 'an ordinary win');
same(kinds(settled(parlay, makeFacts('g1', 30, 20), upset), []), ['bigWin']);
same(kinds(lost, lostBy1), ['badBeat'], 'lost by half a point');
same(kinds(lost, lostBy1, {bankroll: 0}), ['badBeat', 'bust']);
same(kinds({...won, isAllIn: true}, []), ['allIn']);
same(kinds({...lost, isPractice: true}, lostBy1, {bankroll: 0}), ['badBeat']);
const open = {isClosed: false, bankroll: 0};
same(kinds({...won, isAllIn: true}, [], open), [], 'an All In is told once betting closes');
same(kinds(lost, lostBy1, open), ['badBeat'], 'and so is an empty bankroll');
same(kinds({...won, stake: 100000, payout: 190000}, []), [], 'the amount never makes a big win');
const at = (price) => ({...won, legs: [{...won.legs[0], price}]});
same([kinds(at(299), [], open), kinds(at(300), [], open)], [[], ['bigWin']]);
const later = {...lost, id: 'ana.later', settledAt: lost.settledAt + 1};
same(
  [lost, later].map((bet) => kinds(bet, [], {bankroll: 0, weekBets: [lost, later]}).includes('bust')),
  [false, true],
  'only the last loss is the bust',
);
same(
  feedItemsFor(lost, {facts: lostBy1, bankroll: 9, weekBets: [], at: NOW, isClosed: false})[0].text,
  'lost Chiefs -3.5 by half a point',
);
same(sharedBetItem({...homeBet, isShared: true}, NOW).text, 'is on Chiefs -3.5 at -110');
same(pickInNews('is on Chiefs -3.5 at -110'), {pick: 'Chiefs -3.5', price: '-110'});
same(pickInNews('hit a 3-leg parlay at +596'), {pick: '3-leg parlay', price: '+596'});
same(pickInNews('lost Over 55.5 by half a point'), null);

// ---- the feed as stories: several people on one pick, one bet's news, and people who joined together are told once
{
  const reasoned = (more) => mustBet(one(spread, 'home', {pickReason: 'gutFeel', ...more}), base).pickReason;
  same([reasoned({isShared: true}), reasoned({isShared: false})], ['gutFeel', null], 'a reason only with a shared bet');
  const bets = {
    a: {legs: [{...homeBet.legs[0]}]},
    b: {legs: [{...homeBet.legs[0], line: -4, price: -105}]},
    c: {legs: [{...homeBet.legs[0], side: 'away'}]},
  };
  const news = (kind, betId, memberId = betId, reactions = {}) => ({
    ...{id: `${betId}:${kind}`, kind, memberId, betId, text: kind, at: 1, reactions},
  });
  const told = feedStories(
    [
      news('bust', 'z'),
      news('allIn', 'z'),
      news('badBeat', 'z'),
      news('memberJoined', null, 'x'),
      news('memberJoined', null, 'y'),
      news('sharedBet', 'b', 'ben', {fire: ['ana', 'cy']}),
      news('sharedBet', 'c', 'cy'),
      news('sharedBet', 'a', 'ana', {fire: ['cy']}),
    ],
    ({betId}) => bets[betId] ?? null,
  );
  same(
    told.map(({weight, tellings}) => [weight, tellings.map(({item}) => item.memberId)]),
    [
      ['badBeat', ['z']],
      ['quiet', ['y', 'x']],
      ['pick', ['ana', 'ben']],
      ['pick', ['cy']],
    ],
  );
  same([told[0].tellings[0].isAllIn, told[0].tellings[0].isBust], [true, true]);
  same(told[2].reactions, {fire: ['ana', 'cy']}, 'a member reacts once');
}

// ---- tails and fades after the fact
{
  const bet = (id, weekId, status, more) => ({
    ...{id, weekId, status, isPractice: false, tailedBetId: null, fadedBetId: null},
    ...more,
  });
  const tailed = {tailedBetId: 'ben.request-0'};
  const older = [
    bet('1', 's-w1', 'won', tailed),
    bet('2', 's-w1', 'lost', {fadedBetId: 'ben.request-0'}),
    bet('3', 's-w1', 'void', tailed),
    bet('4', 's-w1', 'won', {...tailed, isPractice: true}),
  ];
  const [record, ...more] = followRecords(older);
  same([record.memberId, record.tailed, record.faded.losses, more], ['ben', {wins: 1, losses: 0, pushes: 0}, 1, []]);
  same(timesTailedIn(older, 'ben'), 2, 'a void is no tail; a practice bet can’t be told from any other');
  const history = {memberId: 'ana', seasons: {s: {weeks: {1: {number: 1, follows: [record]}}, end: null}}};
  const now = [bet('5', 's-w2', 'won', tailed), bet('6', 's-w2', 'lost', tailed), bet('7', 'r-w9', 'won', tailed)];
  const seen = (unseenIds) =>
    seasonFollowRecord('ben', {seasonId: 's', history, bets: [...now, ...older], unseenIds}).tailed;
  same(seen([]), {wins: 2, losses: 1, pushes: 0}, 'a week with a record is not counted twice');
  same(seen(['6']), {wins: 2, losses: 0, pushes: 0}, 'a result not seen yet is not in it');
  same(seen(['1']), {wins: 1, losses: 1, pushes: 0}, 'nor one of a week that is final');
}
same(areOpposite(legOn(points, 'over'), legOn(total, 'under')), false);

// ---- how a bet stands while the game is on: what it would grade as at this score
{
  const live = makeGame('g-now', {state: 'live', awayScore: 17, homeScore: 20});
  const leg = (marketKind, side, line = null, prop = null) => ({marketKind, side, line, prop});
  same(legMarginNow(leg('spread', 'home', -2.5), live), 0.5, 'covering by half a point');
  same(legMarginNow(leg('spread', 'away', 3), live), 0, 'on the number');
  same(legMarginNow(leg('moneyline', 'away'), live), -3, 'down three');
  same(legMarginNow(leg('total', 'under', 48.5), live), 11.5, 'room under the total');
  same(legMarginNow(leg('total', 'over', 48.5), makeGame('g-soon')), null, 'nothing to say before the start');
  const prop = {playerId: '1', playerName: 'A B', teamId: 'KC', stat: 'points'};
  same(legMarginNow(leg('playerProp', 'over', 20.5, prop), live), null, 'a prop waits for the box score');
  same(
    [pointsToGoOver(48.5, live), pointsToGoOver(48, live), pointsToGoOver(37, live)],
    [12, 12, 1],
    'points to go over',
  );
  same(pointsToGoOver(30.5, live), 0, 'already over');
}

console.log(`Passed model-bets: ${cases} cases`);
