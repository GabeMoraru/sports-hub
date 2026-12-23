// Run in Node. What the turnover tells of a closed week (src/model/turnover.ts), and who was on a bet with me
// (src/model/company.ts).
import assert from 'node:assert/strict';
import {companyOf} from '../src/model/company.ts';
import {turnoverOf} from '../src/model/turnover.ts';

const same = (actual, expected, what) => assert.deepEqual(actual, expected, what);
const GAMES = {kc: ['Chiefs', 'Bills', 'BUF @ KC'], ny: ['Knicks', 'Celtics', 'BOS @ NY']};
const leg = (gameId, marketKind, side, result = 'open') => {
  const [home, away, gameLabel] = GAMES[gameId];
  const team = side === 'home' ? home : away;
  const label = {moneyline: `${team} to win`, spread: `${team} -3.5`, total: `${side} 47.5`}[marketKind];
  return {gameId, marketKind, side, result, label, gameLabel, prop: null};
};
let made = 0;
const bet = (memberId, legs, stake = 100, more = {}) => ({
  ...{id: `${memberId}-${++made}`, memberId, weekId: 'w', legs, stake, status: 'open', isPractice: false},
  ...{isAllIn: false, placedAt: made, tailedBetId: null, fadedBetId: null},
  ...more,
});
const placed = (ids) => ids.map((memberId, index) => ({memberId, place: index + 1, isTied: false, profit: -index}));
const beatsOf = (bets, rows = []) =>
  Object.fromEntries((turnoverOf('w', bets, rows)?.beats ?? []).map((beat) => [beat.kind, beat]));
const names = ({backers}) => backers.map(({memberId}) => memberId);
const [KC, KC_COVER, BILLS] = [
  leg('kc', 'moneyline', 'home'),
  leg('kc', 'spread', 'home'),
  leg('kc', 'spread', 'away'),
];
const KNICKS = leg('ny', 'moneyline', 'home');

// a pick is shared whatever line each took, by singles and parlays; someone on it twice is one of them, with both stakes
{
  const {turn, shared, split, allIns} = beatsOf([
    bet('ana', [KC], 50),
    bet('ana', [KC_COVER], 75),
    bet('ben', [KC, KNICKS], 100),
    bet('cy', [KNICKS], 200),
    bet('di', [BILLS], 25),
  ]);
  same([turn.members, turn.bets, turn.chips], [4, 5, 450]);
  // two each on the Chiefs and the Knicks: the tie goes to the pick with more chips on it
  same([shared.what, names(shared), shared.bettors], ['the Knicks', ['cy', 'ben'], 4]);
  same(
    split.sides.map((side) => [side.what, names(side), side.backers.map(({chips}) => chips)]),
    [
      ['the Chiefs', ['ana', 'ben'], [125, 100]],
      ['the Bills', ['di'], [25]],
    ],
  );
  assert.equal(allIns, undefined);
}
// what never counted is not told: practice, a void bet, a void leg, another week
{
  const {turn, shared} = beatsOf([
    bet('ana', [KC]),
    bet('ben', [KC], 100, {isPractice: true}),
    bet('cy', [KC], 100, {status: 'void'}),
    bet('di', [leg('kc', 'moneyline', 'home', 'void'), KNICKS]),
    bet('eve', [KC], 100, {weekId: 'before'}),
  ]);
  same([turn.members, turn.bets], [2, 2]);
  assert.equal(shared, undefined);
  assert.equal(turnoverOf('w', [bet('ben', [KC], 100, {isPractice: true})], []), null);
}
// two members: a duel is a split, and a game that is over divides nobody any more
{
  same(names(beatsOf([bet('ana', [KC]), bet('ben', [KC_COVER])]).shared), ['ana', 'ben']);
  const {shared, split} = beatsOf([bet('ana', [KC]), bet('ben', [BILLS])]);
  assert.equal(shared, undefined);
  same(split.sides.map(names).flat().toSorted(), ['ana', 'ben']);
  const isOver = {status: 'won'};
  const over = beatsOf([
    bet('ana', [leg('kc', 'moneyline', 'home', 'won')], 100, isOver),
    bet('ben', [leg('kc', 'moneyline', 'away', 'lost')], 100, {status: 'lost'}),
  ]);
  assert.equal(over.split, undefined);
}
// fifty members: everyone is there, the evenest big split wins over a lopsided one, the biggest All In leads
{
  const ids = Array.from({length: 50}, (_, index) => 'm' + String(index).padStart(2, '0'));
  const bets = ids.flatMap((id, index) => [
    bet(id, [index < 47 ? KC : BILLS]),
    bet(id, [leg('ny', 'total', index % 2 ? 'over' : 'under')]),
  ]);
  bets.push(bet('m03', [KNICKS], 400, {isAllIn: true}), bet('m07', [KNICKS], 900, {isAllIn: true}));
  const {shared, split, allIns, places} = beatsOf(bets, [
    ...placed(ids.slice(0, 49)),
    {memberId: 'm49', place: null, isTied: false, profit: 5},
  ]);
  same([shared.backers.length, shared.bettors], [47, 50]);
  same(
    split.sides.map(({what, backers}) => [what, backers.length]),
    [
      ['the over', 25],
      ['the under', 25],
    ],
  );
  same(
    allIns.allIns.map(({memberId, chips}) => [memberId, chips]),
    [
      ['m07', 900],
      ['m03', 400],
    ],
  );
  same([places.places.length, places.places[0].memberId, places.open], [49, 'm00', 102]);
}

// ---- on a bet with me, or against it: each member once, and only bets that stood
{
  const mine = bet('me', [KC], 100, {tailedBetId: 'theirs'});
  const following = (memberId, link, more) => bet(memberId, [KC], null, {[link]: mine.id, ...more});
  const others = [
    bet('ana', [KC], null, {id: 'theirs'}),
    following('ben', 'tailedBetId'),
    following('ben', 'tailedBetId'),
    following('cy', 'tailedBetId', {status: 'void'}),
    following('di', 'fadedBetId'),
    bet('eve', [KC], null, {tailedBetId: 'another'}),
  ];
  same(companyOf(mine, others), {rodeWith: ['ben'], faded: ['di'], followed: {memberId: 'ana', how: 'tailed'}});
  same(companyOf({...mine, tailedBetId: 'gone'}, []), {rodeWith: [], faded: [], followed: null});
}
console.log('Passed the turnover');
