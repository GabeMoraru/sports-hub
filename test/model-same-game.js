// Same game parlays: which pairs may share a ticket, what they pay against what was measured, and how one settles.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decideBet} from '../src/model/betting.ts';
import {feedItemsFor} from '../src/model/feed.ts';
import {chipsOnGame, countingChips} from '../src/model/limits.ts';
import {fairChance, isSameOrBetterPrice, parlayPrice, payoutOf, toDecimal} from '../src/model/odds.ts';
import {chanceOfBoth, priceSameGame} from '../src/model/sameGame.ts';
import {closeOutBet, settleBet} from '../src/model/settlement.ts';
import {betIfEndedNow} from '../src/model/stretch.ts';
import {ridingAfter, wonPrice} from '../src/model/winSize.ts';
import {makeContext, makeFacts, makeGame, makeMarket, makeSlip, mustBet, NOW} from './support/model.js';

let cases = 0;
const same = (actual, expected, what) => (cases++, assert.deepEqual(actual, expected, what));

// ---- the chance of both: two coin flips have an exact answer, 1/4 + asin(correlation) / 2 pi
for (const correlation of [0, 0.1, 0.4, 0.6]) {
  const exact = 0.25 + Math.asin(correlation) / (2 * Math.PI);
  assert.ok(Math.abs(chanceOfBoth(0.5, 0.5, correlation) - exact) < 1e-6, `coin flips at ${correlation}`);
}
assert.ok(Math.abs(chanceOfBoth(0.9, 0.2, 0.0001) - 0.18) < 1e-4, 'next to none: the product');
assert.ok(chanceOfBoth(0.95, 0.9, 0.6) <= 0.9, 'never likelier than the less likely one');

// ---- never a profit, at the strongest the pairs were measured, whatever the two prices
const MEASURED = JSON.parse(readFileSync(new URL('fixtures/same-game-correlations.json', import.meta.url), 'utf8'));
const PRICES = [-900, -400, -200, -135, -110, 100, 130, 200, 400, 800];
/** the other side at the book's usual cut */
const otherSideOf = (price) => {
  const chance = 1.045 - 1 / toDecimal(price);
  return chance >= 0.5 ? -Math.round((100 * chance) / (1 - chance)) : Math.round((100 * (1 - chance)) / chance);
};
const [HOME, AWAY] = ['KC', 'NE'];
/** the market a measured name stands for, with the picked side at `price` */
function pickOf(name, league, side, price, {teamId, playerId}) {
  const other = side === 'over' ? 'under' : side === 'under' ? 'over' : side === 'home' ? 'away' : 'home';
  const prices = {[side]: price, [other]: otherSideOf(price)};
  if (name === 'side') return {market: makeMarket('g', 'moneyline', null, prices), side, price};
  if (name === 'total') return {market: makeMarket('g', 'total', 47.5, prices), side, price};
  const market = makeMarket('g', 'playerProp', 5.5, prices, {stat: name});
  return {market: {...market, id: market.id + playerId, prop: {...market.prop, playerId, teamId}}, side, price};
}
let best = {edge: -Infinity};
for (const [league, pairs] of Object.entries(MEASURED))
  for (const [name, {low, high}] of Object.entries(pairs)) {
    const [relation, pair] = name.includes(':') ? name.split(':') : ['teammates', name];
    const [first, second] = pair.split('+');
    const game = makeGame('g', {league});
    // pointing the same way, and apart
    for (const [sides, correlation] of [
      [[first === 'side' ? 'home' : 'over', 'over'], high],
      [[first === 'side' ? 'away' : 'under', 'over'], -low],
    ])
      for (const priceA of PRICES)
        for (const priceB of PRICES) {
          const a = pickOf(first, league, sides[0], priceA, {teamId: HOME, playerId: 'a'});
          const b = pickOf(second, league, sides[1], priceB, {
            teamId: relation === 'opponents' ? AWAY : HOME,
            playerId: 'b',
          });
          const answer = priceSameGame([a, b], game);
          if (!answer.ok) {
            // refused only for being next to decided, never for want of a number
            same(answer.code, 'sameGameTied', `${league} ${name}`);
            continue;
          }
          const apart = parlayPrice([priceA, priceB]);
          assert.ok(isSameOrBetterPrice(apart, answer.price), `${league} ${name} pays more than two games would`);
          const fair = [priceA, priceB].map((price) => fairChance(price, otherSideOf(price)));
          const edge = chanceOfBoth(...fair, correlation) * toDecimal(answer.price) - 1;
          if (edge > best.edge) best = {edge, league, name, priceA, priceB, price: answer.price};
        }
  }
assert.ok(best.edge < -0.03, `the best same game parlay keeps the bettor under -3%: ${JSON.stringify(best)}`);

// ---- what may share a ticket
const g1 = makeGame('g1');
const g2 = makeGame('g2');
const spread = makeMarket('g1', 'spread', -3, {home: -110, away: -110});
const winner = makeMarket('g1', 'moneyline', null, {home: -180, away: 155});
const total = makeMarket('g1', 'total', 47.5, {over: -110, under: -110});
const passing = makeMarket('g1', 'playerProp', 250.5, {over: -115, under: -115}, {stat: 'passingYards'});
const rushing = makeMarket('g1', 'playerProp', 20.5, {over: -115, under: -115}, {stat: 'rushingYards'});
const mate = makeMarket('g1', 'playerProp', 60.5, {over: -115, under: -115}, {stat: 'receivingYards'});
mate.id += ':mate';
mate.prop = {...mate.prop, playerId: 'p2', playerName: 'Lee Moss'};
const stranger = {...mate, id: 'g1:stranger', prop: {...mate.prop, teamId: 'SEA'}};
const oneWay = makeMarket('g1', 'playerProp', 30.5, {over: -115}, {stat: 'rushingYards'});
oneWay.prop = {...oneWay.prop, playerId: 'p3'};
const touchdown = makeMarket('g1', 'playerProp', null, {yes: 140}, {stat: 'anytimeTouchdown'});
const longshot = (playerId) => {
  const market = makeMarket('g1', 'playerProp', 9.5, {over: 5000, under: -20000}, {stat: 'receptions'});
  return {...market, id: `g1:${playerId}`, prop: {...market.prop, playerId}};
};
const elsewhere = makeMarket('g2', 'spread', -3, {home: -110, away: -110});
const markets = [
  spread,
  winner,
  total,
  passing,
  rushing,
  mate,
  stranger,
  oneWay,
  touchdown,
  elsewhere,
  longshot('a'),
  longshot('b'),
];
const base = makeContext({markets, games: [g1, g2]});
const ANY_PRICE = {seenSameGamePrice: -100_000};
const codeOf = (picks, more = ANY_PRICE, context = base) => {
  const decision = decideBet(makeSlip(picks, more), context);
  return decision.ok ? 'ok' : decision.code;
};
for (const [expected, picks, what] of [
  [
    'ok',
    [
      [spread, 'home'],
      [total, 'over'],
    ],
    'a side and the total',
  ],
  [
    'ok',
    [
      [winner, 'away'],
      [passing, 'under'],
    ],
    'a side and a player',
  ],
  [
    'ok',
    [
      [total, 'over'],
      [mate, 'over'],
    ],
    'the total and a player',
  ],
  [
    'ok',
    [
      [passing, 'over'],
      [mate, 'over'],
    ],
    'two players',
  ],
  [
    'sameGameTied',
    [
      [winner, 'home'],
      [spread, 'home'],
    ],
    'one team twice',
  ],
  [
    'sameGameTied',
    [
      [winner, 'home'],
      [spread, 'away'],
    ],
    'both teams',
  ],
  [
    'sameGameTied',
    [
      [total, 'over'],
      [total, 'under'],
    ],
    'both sides of the total',
  ],
  [
    'sameGameTied',
    [
      [passing, 'over'],
      [rushing, 'over'],
    ],
    'one player twice',
  ],
  [
    'sameGameUnpriced',
    [
      [spread, 'home'],
      [oneWay, 'over'],
    ],
    'no other side to take the cut out by',
  ],
  [
    'sameGameUnpriced',
    [
      [spread, 'home'],
      [touchdown, 'yes'],
    ],
    'a touchdown is priced one way',
  ],
  [
    'sameGameUnpriced',
    [
      [spread, 'home'],
      [stranger, 'over'],
    ],
    'a player of neither team',
  ],
  [
    'sameGameUnpriced',
    [
      [longshot('a'), 'over'],
      [longshot('b'), 'over'],
    ],
    'longer together than any price a bet may have',
  ],
  [
    'sameGameParlay',
    [
      [spread, 'home'],
      [total, 'over'],
      [mate, 'over'],
    ],
    'three of one game',
  ],
  [
    'sameGameParlay',
    [
      [spread, 'home'],
      [total, 'over'],
      [elsewhere, 'home'],
    ],
    'another game beside them',
  ],
])
  same(codeOf(picks), expected, what);
{
  const live = makeGame('g1', {state: 'live', startsAt: NOW - 1000});
  const liveMarkets = [
    makeMarket('g1', 'spread', -3, {home: -110, away: -110}, {phase: 'live'}),
    makeMarket('g1', 'total', 47.5, {over: -110, under: -110}, {phase: 'live'}),
  ];
  const picks = [
    [liveMarkets[0], 'home'],
    [liveMarkets[1], 'over'],
  ];
  same(
    codeOf(picks, ANY_PRICE, makeContext({markets: liveMarkets, games: [live]})),
    'sameGameParlay',
    'once it started',
  );
  // college players have no recorded lines to measure against
  const college = {...base, games: [{...g1, league: 'ncaaf'}]};
  same(
    codeOf(
      [
        [total, 'over'],
        [mate, 'over'],
      ],
      ANY_PRICE,
      college,
    ),
    'sameGameUnpriced',
    'a college player',
  );
  same(
    codeOf(
      [
        [total, 'over'],
        [spread, 'home'],
      ],
      ANY_PRICE,
      college,
    ),
    'ok',
    'a college side and total',
  );
}

// ---- the price on screen is the least that is taken
const together = [
  [passing, 'over'],
  [mate, 'over'],
];
const asked = priceSameGame(
  together.map(([market, side]) => ({market, side, price: -115})),
  g1,
);
same(codeOf(together, {seenSameGamePrice: asked.price}), 'ok');
same(codeOf(together, {seenSameGamePrice: asked.price + 1}), 'oddsChanged', 'it pays less by now');
same(codeOf(together, {}), 'oddsChanged', 'an older phone, which cannot say what it showed');
same(codeOf(together, {...ANY_PRICE, useBoost: true}), 'noBoostsLeft', 'boosts go on singles');
assert.ok(asked.price < parlayPrice([-115, -115]), 'less than two games would');

// ---- one ticket on one game
const bet = mustBet(
  makeSlip(
    [
      [spread, 'home'],
      [passing, 'over'],
    ],
    {...ANY_PRICE, stake: 200},
  ),
  base,
);
same(bet.payout, payoutOf(200, [bet.sameGamePrice]));
same(chipsOnGame([bet], 'g1').all, 200, 'the stake counts once');
same(codeOf([[total, 'over']], {stake: 51}, {...base, weekBets: [bet]}), 'gameLimit');
same(codeOf([[winner, 'away']], {stake: 25}, {...base, weekBets: [bet]}), 'bothSides');
same(countingChips(mustBet(makeSlip([[winner, 'home']]), base)), 55, 'a bet with one pick goes by that pick');
same(countingChips({stake: 100, legs: bet.legs, sameGamePrice: -200}), 50, 'and this one by its one price');

const facts = (homeScore, awayScore, yards) =>
  makeFacts('g1', homeScore, awayScore, {players: {p1: {played: yards !== null, stats: {passingYards: yards ?? 0}}}});
const settled = (...known) => settleBet(bet, [facts(...known)], NOW);
const alone = (price) => payoutOf(200, [price]);
for (const [known, status, payout, what] of [
  [[30, 20, 300], 'won', bet.payout, 'both'],
  [[30, 20, 200], 'lost', bet.payout, 'one lost'],
  [[23, 20, 300], 'won', alone(-115), 'the spread pushed: the player at his own price'],
  [[30, 20, null], 'won', alone(-110), 'he sat out: the spread at its own price'],
  [[23, 20, null], 'push', 200, 'nothing left'],
  [[20, 23, null], 'lost', alone(-110), 'what was left lost'],
]) {
  const result = settled(...known);
  same([result.status, result.payout], [status, payout], what);
}
{
  // graded in part, and corrected later: the one price is back
  const half = settleBet(bet, [{...facts(30, 20, 300), players: null}], NOW);
  same([half.status, half.payout, half.legs[0].result], ['open', bet.payout, 'won']);
  const closed = closeOutBet(half, NOW);
  same([closed.status, closed.payout], ['won', alone(-110)], 'closing the week voids only the leg nobody could grade');
  const pushed = settled(23, 20, 300);
  same(settleBet(pushed, [facts(30, 20, 300)], NOW).payout, bet.payout, 'a corrected score');
  const won = settled(30, 20, 300);
  same([wonPrice(won), ridingAfter(won, 1), ridingAfter(won, 2)], [bet.sameGamePrice, alone(-110), bet.payout]);
  same(wonPrice(pushed), -115);
  const [item] = feedItemsFor({...won, isAllIn: true}, {facts: [], bankroll: 9, weekBets: [], at: NOW, isClosed: true});
  same(item.text, `went all in on a same game parlay at +${bet.sameGamePrice} and won`);
  const playing = {...g1, state: 'live', homeScore: 30, awayScore: 20};
  const now = (passingYards) => betIfEndedNow(bet, {gameOf: () => playing, statsOf: () => ({passingYards})});
  same([now(300), now(100).state], [{state: 'winning', returns: bet.payout}, 'losing']);
}
console.log(
  `same game parlays: ${cases} cases; the bettor's best is ${(best.edge * 100).toFixed(1)}% (${best.league} ${best.name})`,
);
