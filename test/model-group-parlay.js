// The group parlay: who may put what on it, when it locks and lapses, and who may bet it as what.
import assert from 'node:assert/strict';
import {decideBet} from '../src/model/betting.ts';
import {feedItemsFor, pickInNews} from '../src/model/feed.ts';
import {feedStories} from '../src/model/feedStories.ts';
import {
  addGroupPick,
  contributorsOf,
  GROUP_PARLAYS_A_WEEK,
  GROUP_STARTS_A_WEEK,
  groupLegOf,
  groupStage,
  lockGroupParlay,
  standingParlays,
  startGroupParlay,
  starterOf,
  takeBackGroupPick,
  withoutMember,
} from '../src/model/groupParlay.ts';
import {settleBet} from '../src/model/settlement.ts';
import {HOUR, makeContext, makeFacts, makeGame, makeMarket, makeSlip, mustBet, NOW, WEEK} from './support/model.js';

let cases = 0;
const same = (actual, expected, what) => (cases++, assert.deepEqual(actual, expected, what));

const games = Array.from({length: 7}, (_, index) => makeGame(`g${index}`, {startsAt: NOW + (index + 2) * HOUR}));
const markets = games.map(({id}) => makeMarket(id, 'spread', -3.5, {home: -110, away: -110}));
const moment = {week: WEEK, games, now: NOW};
const legOf = (memberId, index, side = 'home', more = {}) =>
  groupLegOf(
    {marketId: `g${index}:spread`, side},
    {memberId, market: markets[index], game: games[index], week: WEEK, now: NOW, ...more},
  );
const leg = (memberId, index, side) => legOf(memberId, index, side).leg;
const must = (change) => (assert.ok(change.ok, change.code), change.parlays);
const codeOf = (change) => (change.ok ? 'ok' : change.code);
/** started by the first of `memberIds`, each on a game of their own */
const built = (memberIds) =>
  memberIds.reduce(
    (parlays, memberId, index) =>
      index
        ? must(addGroupPick(parlays, {id: 'p', leg: leg(memberId, index)}, moment))
        : must(startGroupParlay(parlays, {id: 'p', leg: leg(memberId, index)}, moment)),
    [],
  );

// ---- what may go on it
same(leg('ana', 0).label, 'Chiefs -3.5');
same(codeOf(legOf('ana', 0, 'home', {now: games[0].startsAt})), 'marketClosed', 'not a game that has started');
const live = makeMarket('g0', 'spread', -3.5, {home: -110, away: -110}, {phase: 'live'});
same(codeOf(legOf('ana', 0, 'home', {market: live, game: {...games[0], state: 'live'}})), 'marketClosed');
same(codeOf(legOf('ana', 0, 'home', {game: {...games[0], startsAt: WEEK.finalizesAt}})), 'marketClosed', 'this week');
same(codeOf(legOf('ana', 0, 'home', {now: WEEK.bettingClosesAt})), 'bettingClosed');
same(codeOf(legOf('ana', 0, 'home', {market: {...markets[0], status: 'suspended'}})), 'marketSuspended');

// ---- a pick each, a game each
const three = built(['ana', 'ben', 'cy']);
same(codeOf(addGroupPick(three, {id: 'p', leg: leg('dee', 1, 'away')}, moment)), 'groupGameTaken', 'either side of it');
const swapped = must(addGroupPick(three, {id: 'p', leg: leg('ben', 4)}, moment))[0];
same(
  swapped.legs.map(({memberId, gameId}) => memberId + gameId),
  ['anag0', 'beng4', 'cyg2'],
  'a second pick takes the place of the first',
);
same(codeOf(addGroupPick(three, {id: 'p', leg: leg('ben', 1, 'away')}, moment)), 'ok', 'the other side of my own');
same(codeOf(addGroupPick(three, {id: 'gone', leg: leg('dee', 4)}, moment)), 'groupParlayGone');

// ---- it locks: by whoever has been on it longest, from three picks on, or by itself at six
same(codeOf(lockGroupParlay(built(['ana', 'ben']), {id: 'p', memberId: 'ana'}, moment)), 'groupTooShort');
same(codeOf(lockGroupParlay(three, {id: 'p', memberId: 'ben'}, moment)), 'groupNotStarter');
const locked = must(lockGroupParlay(three, {id: 'p', memberId: 'ana'}, moment));
same(locked[0].lockedAt, NOW);
same(must(lockGroupParlay(locked, {id: 'p', memberId: 'ana'}, moment)), locked, 'a retry changes nothing');
same(codeOf(addGroupPick(locked, {id: 'p', leg: leg('dee', 4)}, moment)), 'groupParlayLocked');
same(codeOf(addGroupPick(locked, {id: 'p', leg: leg('ben', 4)}, moment)), 'groupParlayLocked');
same(codeOf(takeBackGroupPick(locked, {id: 'p', memberId: 'ben'}, moment)), 'groupParlayLocked');
const six = built(['ana', 'ben', 'cy', 'dee', 'eli', 'fay']);
same(six[0].lockedAt, NOW, 'the sixth pick locks it');
same(codeOf(addGroupPick(six, {id: 'p', leg: leg('fay', 5)}, moment)), 'ok', 'the retry of the pick that did');
same(codeOf(addGroupPick(six, {id: 'p', leg: leg('gus', 6)}, moment)), 'groupParlayLocked');
const left = must(takeBackGroupPick(three, {id: 'p', memberId: 'ana'}, moment));
same(starterOf(left[0]), 'ben', 'whoever started it left: the next one may lock it');
same(must(takeBackGroupPick(built(['ana']), {id: 'p', memberId: 'ana'}, moment)), [], 'the last pick takes it along');

// ---- it lapses with its first game; one called off comes off, and may be what locks it out
const at = (now, changed = games) => ({week: WEEK, games: changed, now});
same(groupStage(three[0], at(games[0].startsAt)), 'lapsed');
same(standingParlays(three, at(games[0].startsAt)), []);
same(groupStage(locked[0], at(games[0].startsAt)), 'played');
same(standingParlays(locked, at(games[0].startsAt)).length, 1);
same(groupStage(three[0], at(NOW, [{...games[1], state: 'live'}])), 'lapsed', 'a game that starts early');
same(groupStage(three[0], {...moment, week: {bettingClosesAt: NOW}}), 'lapsed', 'betting has closed');
const oneOff = games.map((game) => (game.id === 'g0' ? {...game, state: 'postponed'} : game));
same(contributorsOf(standingParlays(three, at(NOW, oneOff))[0]), ['ben', 'cy']);
same(groupStage(standingParlays(three, at(games[0].startsAt, oneOff))[0], at(games[0].startsAt, oneOff)), 'open');
same(codeOf(lockGroupParlay(three, {id: 'p', memberId: 'ben'}, at(NOW, oneOff))), 'groupTooShort');
same(standingParlays(locked, at(NOW, oneOff)), locked, 'a locked one never changes');

// ---- limits
const start = (parlays, memberId, id = 'q') => startGroupParlay(parlays, {id, leg: leg(memberId, 0)}, moment);
same(codeOf(start(three, 'ana')), 'groupParlayOpen');
same(codeOf(start(three, 'ben')), 'ok', 'on someone else’s and starting one');
const lockedOnes = (count, memberOf) =>
  Array.from({length: count}, (_, index) => ({...locked[0], id: `p${index}`, legs: [leg(memberOf(index), 0)]}));
same(
  codeOf(
    start(
      lockedOnes(GROUP_STARTS_A_WEEK, () => 'ana'),
      'ana',
    ),
  ),
  'groupParlaysFull',
);
same(
  codeOf(
    start(
      lockedOnes(GROUP_PARLAYS_A_WEEK, (index) => 'm' + index),
      'ana',
    ),
  ),
  'groupParlaysFull',
);

// ---- someone leaves Sports Hub
same(contributorsOf(withoutMember(three, 'ana')[0]), ['ben', 'cy']);
same(withoutMember(locked, 'ana')[0].legs.length, 3);
same(contributorsOf(withoutMember(locked, 'ana')[0]), ['ben', 'cy']);

// ---- betting it
const picks = [0, 1, 2].map((index) => [markets[index], 'home']);
const context = (more) => makeContext({markets, games, groupParlay: locked[0], ...more});
const bet = mustBet(makeSlip(picks.toReversed(), {groupParlayId: 'p'}), context());
same(bet.groupParlay, {id: 'p', pickedBy: ['cy', 'ben', 'ana']}, 'whose pick each leg is, in the bet’s own order');
same(bet.isShared, true, 'placing it shares it');
const refusal = (slip, more) => codeOf(decideBet(slip, context(more)));
const slipOf = (chosen) => makeSlip(chosen, {groupParlayId: 'p'});
same(refusal(slipOf(picks), {memberId: 'zed'}), 'groupNotOn');
same(refusal(slipOf(picks), {groupParlay: three[0]}), 'groupParlayGone', 'not locked');
same(refusal(slipOf(picks), {groupParlay: null}), 'groupParlayGone');
same(refusal(slipOf(picks.slice(0, 2))), 'groupParlayGone', 'a leg short');
same(refusal(slipOf([...picks.slice(0, 2), [markets[2], 'away']])), 'groupParlayGone', 'the other side of one');
same(refusal(slipOf([...picks, [markets[4], 'home']])), 'groupParlayGone', 'one more');
const moved = markets.map((market, index) =>
  index ? market : makeMarket('g0', 'spread', -4.5, {home: -110, away: -110}),
);
same(refusal(slipOf([[moved[0], 'home'], ...picks.slice(1)]), {markets: moved}), 'ok', 'at today’s line');
same(refusal(slipOf(picks), {markets: moved}), 'oddsChanged');
const against = mustBet(makeSlip([[markets[0], 'away']]), makeContext({markets, games}));
same(refusal(slipOf(picks), {weekBets: [against]}), 'bothSides', 'every rule of a bet holds');

// ---- and what everyone hears of it: once, whoever had it and at whatever price
const facts = [makeFacts('g0', 30, 10), makeFacts('g1', 30, 10), makeFacts('g2', 20, 18)];
const second = {...mustBet(slipOf(picks), context({memberId: 'ben'})), payout: 700};
second.legs = second.legs.map((one) => ({...one, price: -105}));
const newsFor = (scores) => {
  const settled = [bet, second].map((one) => settleBet(one, scores, NOW + 30 * HOUR));
  const items = settled.flatMap((one) =>
    feedItemsFor(one, {facts: scores, bankroll: 900, weekBets: settled, at: NOW, isClosed: false}),
  );
  return feedStories(items, ({betId}) => settled.find(({id}) => id === betId));
};
const [lost, ...rest] = newsFor(facts);
same([rest.length, lost.weight, lost.tellings.length], [0, 'badBeat', 2]);
assert.match(lost.tellings[0].item.text, /^went 2 for 3: Chiefs -3.5 sank the group parlay at \+/);
const [won] = newsFor(facts.map((one) => ({...one, homeScore: 40})));
same([won.weight, won.tellings.length], ['win', 2]);
same(pickInNews(won.tellings[0].item.text).pick, 'Group parlay');

console.log(`Passed group parlay rules: ${cases} cases`);
