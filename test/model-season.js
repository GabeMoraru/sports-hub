// Weeks on New York's clock, the season, playoffs, tiers, head-to-head and usernames, in plain Node.
import assert from 'node:assert/strict';
import * as season from '../src/model/season.ts';
import * as crowning from '../src/model/crowning.ts';
import {countingChips, countingChipsOf} from '../src/model/limits.ts';
import {summarizeWeek} from '../src/model/settlement.ts';
import {weekTable} from '../src/model/table.ts';
import {usernameKey, usernameLook, usernameProblem} from '../src/model/username.ts';
import {bettingClosesAt, createWeek, weekBoundsAt} from '../src/model/week.ts';

const {playWeek, rankStandings} = season;
let cases = 0;
const same = (actual, expected, what) => (cases++, assert.deepEqual(actual, expected, what));

// ---- weeks
const iso = (at) => new Date(at).toISOString().slice(0, 16);
for (const [at, opens, monday, finalizes] of [
  ['2026-10-21T16:00Z', '2026-10-20T10:00', '2026-10-26T10:00', '2026-10-27T10:00'],
  ['2026-10-20T09:59Z', '2026-10-13T10:00', '2026-10-19T10:00', '2026-10-20T10:00'], // Tuesday 5:59
  ['2026-10-20T10:00Z', '2026-10-20T10:00', '2026-10-26T10:00', '2026-10-27T10:00'], // Tuesday 6:00
  ['2026-10-30T12:00Z', '2026-10-27T10:00', '2026-11-02T11:00', '2026-11-03T11:00'], // clocks go back
  ['2026-11-01T06:30Z', '2026-10-27T10:00', '2026-11-02T11:00', '2026-11-03T11:00'], // the hour that happens twice
  ['2027-03-14T07:30Z', '2027-03-09T11:00', '2027-03-15T10:00', '2027-03-16T10:00'], // clocks go forward
  ['2027-01-01T04:00Z', '2026-12-29T11:00', '2027-01-04T11:00', '2027-01-05T11:00'], // over New Year
]) {
  const bounds = weekBoundsAt(Date.parse(at));
  same([iso(bounds.opensAt), iso(bounds.mondayStartsAt), iso(bounds.finalizesAt)], [opens, monday, finalizes], at);
}
const game = (startsAt, state = 'scheduled') => ({startsAt: Date.parse(startsAt), state});
const bounds = weekBoundsAt(Date.parse('2026-10-21T16:00Z'));
for (const [games, closes] of [
  [[], '2026-10-27T10:00'],
  [[game('2026-10-27T00:15Z'), game('2026-10-26T23:00Z'), game('2026-10-25T17:00Z')], '2026-10-26T23:00'],
  [[game('2026-10-26T23:00Z', 'canceled'), game('2026-10-27T00:15Z')], '2026-10-27T00:15'],
  [[game('2026-10-26T04:30Z'), game('2026-10-28T23:00Z')], '2026-10-27T10:00'], // half past midnight is still Sunday
])
  same(iso(bettingClosesAt(bounds, games)), closes);
const week = createWeek({seasonId: 's1', number: 2, stage: 'regular', boostedGameId: null}, bounds.opensAt, [
  game('2026-10-26T23:00Z'),
]);
same([week.id, iso(week.bettingClosesAt)], ['s1-w2', '2026-10-26T23:00']);

// ---- all-play weeks
const summary = (memberId, profit, settledBets = 5, countingChips = settledBets * 150) => ({
  memberId,
  profit,
  settledBets,
  countingChips,
});
const recordsOf = (results) => Object.fromEntries(results.map((r) => [r.memberId, [r.wins, r.losses, r.ties]]));
same(recordsOf(playWeek('w1', [summary('a', 300), summary('b', -50), summary('c', -50), summary('d', -1000)])), {
  a: [3, 0, 0],
  b: [1, 1, 1],
  c: [1, 1, 1],
  d: [0, 3, 0],
});
const mixed = playWeek('w1', [
  ...['a', 'b', 'c', 'd', 'e'].map((id, i) => summary(id, 100 - i * 50)), // 100, 50, 0, -50, -100
  summary('missed', 0, 0),
  summary('oneLuckyBet', 900, 1),
  summary('oneBadBet', -1000, 1),
  summary('stoppedAtFour', -60, 4),
]);
same(recordsOf(mixed), {
  a: [4, 0, 0],
  b: [3, 1, 0],
  c: [2, 2, 0],
  d: [1, 3, 0],
  e: [0, 4, 0],
  missed: [2, 3, 0],
  oneLuckyBet: [2, 3, 0],
  oneBadBet: [0, 5, 0],
  stoppedAtFour: [1, 4, 0],
});
const thin = playWeek('w1', [
  summary('a', -300),
  summary('b', -400),
  summary('c', -10, 5, 599),
  summary('d', -20, 5, 600),
]);
same(
  thin.map(({isCounted}) => isCounted),
  [true, true, false, true],
  'five bets count only with 600 chips that count',
);
same(recordsOf(thin).d, [2, 0, 0], 'a week short of chips is nobody’s opponent');
same(recordsOf(playWeek('w1', [summary('a', -5), summary('b', 0, 0)])), {a: [1, 0, 0], b: [0, 1, 0]}, 'alone');

// ---- the chips a week needs: a stake, or what it would win if that is less
const priced = (stake, ...prices) => ({stake, legs: prices.map((price) => ({price}))});
for (const [bet, chips, what] of [
  [priced(100, -500), 20],
  [priced(100, -110), 90, '90.9 is 90, as it would pay'],
  [priced(100, 100), 100],
  [priced(100, 150), 100, 'never more than the stake'],
  [priced(100, -101), 99],
  [priced(25, -5000), 0, 'less than a chip is none'],
  [priced(100, -110, -110), 100, 'a parlay is one bet at its combined price'],
  [priced(100, -500, -500), 44, 'also a short one'],
  [{...priced(100, -500), boostPercent: 30}, 20, 'a boost adds nothing'],
])
  same(countingChips(bet), chips, what);
// each bet is rounded on its own: 5 x 119.99 is not 600
same(
  [countingChipsOf(Array(5).fill(priced(131, -110))), countingChipsOf(Array(5).fill(priced(132, -110)))],
  [595, 600],
);
/** the same bets through the server's total and the closed week's table */
const CLOSES_AT = 1000;
const isCounted = (bets) => {
  const own = bets.map((bet, id) => ({...bet, id: String(id), memberId: 'a', weekId: 'w'}));
  const summary = summarizeWeek('a', 'w', CLOSES_AT, own, []);
  const [row] = weekTable({
    ...{weekId: 'w', memberIds: ['a'], bets: own, bankrolls: {a: 1000}, bettingClosesAt: CLOSES_AT, isClosed: true},
  });
  same(row.canCount, season.isCountedWeek(summary), 'the table and the server agree');
  return [season.isCountedWeek(summary), summary.settledBets, summary.countingChips];
};
const ended = (status, bets, more = {}) => bets.map((bet) => ({...bet, status, isPractice: false, ...more}));
const favorites = Array(5).fill(priced(200, -5000));
same(isCounted(ended('won', favorites)), [false, 5, 20], 'five safe favorites with the whole bankroll');
same(isCounted(ended('won', Array(5).fill(priced(250, -500)))), [false, 5, 250], 'at the most a game takes');
const ordinary = [priced(150, -110), priced(200, -110), priced(100, 140), priced(200, -120), priced(75, -110, 130)];
for (const status of ['won', 'lost', 'push']) same(isCounted(ended(status, ordinary)), [true, 5, 658], status);
same(
  isCounted([...ended('won', ordinary.slice(1)), ...ended('void', ordinary.slice(0, 1))]),
  [false, 4, 522],
  'a void',
);
// voided once betting had closed: nobody could replace it. Two a week at most, and never one placed after the score
const [first, ...rest] = ordinary;
const voided = (bets, more = {}) => ended('void', bets, {settledAt: CLOSES_AT, ...more});
const pastPosted = {...first, legs: [{...first.legs[0], isPastPosted: true}]};
same(isCounted([...ended('lost', rest), ...voided([first])]), [true, 5, 658], 'voided on Monday night');
same(isCounted([...ended('lost', rest), ...voided([first], {settledAt: CLOSES_AT - 1})]), [false, 4, 522], 'before');
same(isCounted([...ended('lost', rest), ...voided([pastPosted])]), [false, 4, 522], 'placed after the score');
same(isCounted([...ended('lost', rest), ...voided([first], {status: 'rejected'})]), [false, 4, 522], 'turned away');
same(isCounted([...ended('lost', rest), ...voided([first], {isPractice: true})]), [false, 4, 522], 'practice');
const [small, big] = [priced(25, -110), priced(250, -110)];
same(isCounted([...ended('won', [big, big]), ...voided([small, big, big])])[1], 4, 'three risks at the least');
same(isCounted([...ended('won', [big]), ...voided([small, big, big])])[2], 681, 'the biggest voids count');
same(isCounted(voided([big, big, big, big, big])), [false, 0, 0], 'only voids: a missed week, not a short one');
same(isCounted(ended('won', ordinary, {isPractice: true}))[2], 0, 'practice');
const oneLongshot = [priced(25, 2000), ...Array(4).fill(priced(243, -5000))];
same(isCounted(ended('won', oneLongshot)), [false, 5, 41], 'a longshot does not carry favorites');

// ---- standings
const ranks = (ids, results) => rankStandings(ids, results).map((row) => row.memberId);
same(ranks(['a', 'b', 'c'], playWeek('w1', [summary('a', 1), summary('b', 5), summary('c', 3)])), ['b', 'c', 'a']);
const tied = [
  ...playWeek('w1', [summary('a', 100), summary('b', 0)]),
  ...playWeek('w2', [summary('a', 0), summary('b', 150)]),
];
same(ranks(['a', 'b'], tied), ['b', 'a'], 'level on wins: total profit');
const level = [
  ...playWeek('w1', [summary('a', 100), summary('b', 0)]),
  ...playWeek('w2', [summary('a', 0), summary('b', 100)]),
];
same(ranks(['b', 'a'], level), ['a', 'b'], 'level on everything: always the same order');
const everyWeek = (count, make) => Array.from({length: count}, (_, i) => playWeek(`w${i + 1}`, make(i))).flat();
const ids = (count) => Array.from({length: count}, (_, i) => 'm' + String(i + 1).padStart(2, '0'));
for (const [members, seats] of [
  [1, 0],
  [3, 2],
  [4, 4],
  [15, 4],
  [16, 8],
  [50, 8],
])
  same(rankStandings(ids(members), []).filter((row) => row.isInPlayoffPosition).length, seats, `${members} members`);
// a late account with one brilliant week cannot take a seat, and empty accounts change nothing
const regulars = ids(6);
const late = everyWeek(7, (i) => [
  ...regulars.map((id, place) => summary(id, -place)),
  ...(i === 6 ? [summary('late', 5000)] : []),
]);
const table = rankStandings([...regulars, 'late'], late);
same(
  table.filter((row) => row.isInPlayoffPosition).map((row) => row.memberId),
  regulars.slice(0, 4),
);
const extras = Array.from({length: 40}, (_, i) => summary('extra' + i, 0, 0));
const padded = everyWeek(7, (i) => [...regulars.map((id, place) => summary(id, -place)), ...(i % 2 ? extras : [])]);
const paddedTable = rankStandings([...regulars, ...extras.map((extra) => extra.memberId)], padded);
same(paddedTable.filter((row) => row.isInPlayoffPosition).length, 4, 'empty accounts do not add playoff seats');
same(paddedTable.find((row) => row.memberId === 'm01').wins, 35, 'nor wins');

// ---- playoffs
const counted = (profits) =>
  Object.entries(profits).map(([memberId, profit]) => ({memberId, profit, isCounted: profit !== null}));
const seeds = ids(8);
const pairsOf = (bracket, round) =>
  bracket.filter((match) => match.round === round).map((match) => [match.higherSeedId, match.lowerSeedId]);
let bracket = season.createBracket('s1', seeds);
same(pairsOf(bracket, 1), [
  ['m01', 'm08'],
  ['m04', 'm05'],
  ['m02', 'm07'],
  ['m03', 'm06'],
]);
const firstRound = counted({m01: 10, m08: 10, m04: 0, m05: 1, m02: null, m07: -900, m03: null, m06: null});
bracket = season.playRound(bracket, seeds, 1, firstRound);
same(
  pairsOf(bracket, 2),
  [
    ['m01', 'm05'],
    ['m03', 'm07'],
  ],
  'a tie and an empty pair go to the higher seed; a week that counts beats one that does not',
);
same(season.playRound(bracket, seeds, 1, firstRound), bracket, 'playing a round twice');
bracket = season.playRound(bracket, seeds, 2, counted({m01: 5, m05: 6, m03: 9, m07: 1}));
same(pairsOf(bracket, 3), [['m03', 'm05']]);
same(season.championOf(bracket), null);
const decided = season.playRound(bracket, seeds, 3, counted({m03: 1, m05: 2}));
same(season.championOf(decided), 'm05');

// ---- how it is told once it is over
same(
  crowning.runOf(decided, 'm05').map((one) => [one.rivalId, one.rivalSeed, one.profit, one.rivalProfit]),
  [
    ['m04', 4, 1, 0],
    ['m01', 1, 6, 5],
    ['m03', 3, 2, 1],
  ],
);
same(crowning.seedOf(decided, 'm05'), 5);
const row = (memberId, rank, wins = 3) => ({memberId, rank, wins, losses: 0, ties: 0});
const finalTable = [...seeds, 'late', 'idle'].map((id, index) => row(id, index + 1, id === 'idle' ? 0 : 3));
const finishFor = (id) => crowning.finishOf(decided, finalTable, id);
same(finishFor('m05'), {kind: 'champion'});
same([finishFor('m01').step.round, finishFor('m03').step.round, finishFor('m03').rounds], [2, 3, 3]);
same(finishFor('late'), {kind: 'missed', rank: 9, members: 10, seats: 8});
same([finishFor('idle'), finishFor('new')], [null, null], 'nobody is told of a season they were not in');

const kept = (id, stake, payout) => ({id, stake, payout, placedAt: 0, picks: ['x'], price: 100, gameLabel: ''});
const wins = [kept('small', 100, 150), kept('big', 200, 520)];
const decidedBy = (profit, rivalProfit, isRivalCounted = true) => {
  const {bet, isDecisive} = crowning.decidingBet(wins, {profit, rivalProfit}, isRivalCounted);
  return [bet.id, isDecisive];
};
same(decidedBy(400, 0), ['big', true], 'lost, it takes its whole payout with it');
same(decidedBy(400, -120), ['big', false], 'level without it: not claimed');
same(decidedBy(400, 0, false), ['big', false], 'no bet decides it against a week that did not count');
same(crowning.decidingBet([], {profit: 0, rivalProfit: -5}, true), null, 'won without a winner');
same(['s2', 's10', 's1', 'sample'].map(crowning.seasonBefore), ['s1', 's9', null, null]);

// what a round did to each, told once; the final is the crowning's
const beats = (of) => seeds.map((id) => crowning.lastBeat(of, id)?.kind ?? null).join(' ');
same(beats(season.createBracket('s1', seeds)), Array(8).fill('qualified').join(' '));
same(beats(bracket), 'wentOut wentOut wentThrough wentOut wentThrough wentOut wentOut wentOut');
same(
  seeds.filter((id) => crowning.lastBeat(decided, id)),
  [],
);
same(crowning.lastBeat(bracket, 'late'), null);
same(crowning.beatId(crowning.lastBeat(bracket, 'm01')), 'wentOut 2');
same(crowning.beatId(crowning.lastBeat(bracket, 'm05')), 'wentThrough 2');

// ---- tiers, head-to-head
const finish = (rank, more = {}) => ({rank, members: 20, isChampion: false, countedWeeks: 7, ...more});
for (const [from, result, to] of [
  ['bronze', finish(1), 'silver'],
  ['platinum', finish(9, {isChampion: true}), 'diamond'],
  ['diamond', finish(1), 'diamond'],
  ['diamond', finish(20), 'platinum'],
  ['gold', finish(10), 'gold'],
  ['gold', finish(1, {countedWeeks: 0}), 'silver'],
  ['bronze', null, 'bronze'],
])
  same(season.nextTier(from, result), to);
const meetings = [
  ...playWeek('w1', [summary('a', 5), summary('b', 1)]),
  ...playWeek('w2', [summary('a', 5), summary('b', 9)]),
  ...playWeek('w3', [summary('a', 5), summary('b', 5)]),
  ...playWeek('w4', [summary('a', 5), summary('b', 1, 4)]),
];
same(season.headToHead('a', 'b', meetings), {memberId: 'a', opponentId: 'b', wins: 1, losses: 1, ties: 1});
{
  const record = (memberId, opponentId, wins, losses) => ({memberId, opponentId, wins, losses, ties: 1});
  const once = [record('a', 'b', 3, 1), record('c', 'a', 2, 4), record('b', 'c', 5, 0)];
  const mine = [record('a', 'b', 3, 1), record('a', 'c', 4, 2)];
  same(season.headToHeadOf('a', once), mine, 'a pair stored once reads the same from either side');
  const bothWays = [...mine, record('b', 'a', 1, 3), record('c', 'a', 2, 4)];
  same(season.headToHeadOf('a', bothWays), mine, 'and a season stored both ways is not counted twice');
}

// ---- joining on the way: the weeks gone, and whether four are left to count
const joinedIn = (number, {after = 1, stage = 'regular'} = {}) =>
  season.seasonLeftFor(1000 + after, {number, stage, opensAt: 1000, bettingClosesAt: 2000});
same(joinedIn(3, {after: -1}), null, 'a member from before this week');
same(joinedIn(1), {missedWeeks: 0, weeksLeft: 7, canMakePlayoffs: true});
same(joinedIn(4), {missedWeeks: 3, weeksLeft: 4, canMakePlayoffs: true});
same(joinedIn(4, {after: 1000}), {missedWeeks: 4, weeksLeft: 3, canMakePlayoffs: false}, 'once betting has closed');
same(joinedIn(8, {stage: 'playoffs'}), {missedWeeks: 7, weeksLeft: 0, canMakePlayoffs: false});
// the ranking agrees: winning every week from the fourth on makes the playoffs, from the fifth it does not
const isInAfterJoiningIn = (number) => {
  const results = Array.from({length: season.REGULAR_WEEKS}, (_, index) => {
    const isHere = index + 1 >= number;
    return playWeek(`j${index + 1}`, [summary('a', 5), summary('b', 1), ...(isHere ? [summary('late', 99)] : [])]);
  }).flat();
  const standing = rankStandings(['a', 'b', 'late'], results).find((one) => one.memberId === 'late');
  return standing.isInPlayoffPosition;
};
same([isInAfterJoiningIn(4), isInAfterJoiningIn(5)], [true, false]);

// ---- usernames
const good = ['Sam', 'big_dog_42', 'x_1', 'badminton', 'Sixteen_letters_', 'housecat', 'ownerless'];
const bad = [
  'ab',
  'seventeen_letters',
  'no spaces',
  'émile',
  'a-b-c',
  '___',
  '__sam__',
  'admin',
  'Adm1n_2',
  'MOD',
  'm_0_d',
];
bad.push('SportsHub', 'Sp0rts_Hub_1', 'DraftKings', 'moderator_x', 'null', 'sam\n');
for (const name of good) same(usernameProblem(name), null, name);
for (const name of bad) same(usernameProblem(name), 'usernameNotAllowed', name);
same(usernameKey('Big_Dog'), usernameKey('big_dog'));
for (const name of ['BiIly', 'bil1y', 'BILIY']) same(usernameLook(name), usernameLook('Billy'), name);
assert.notEqual(usernameLook('Billy'), usernameLook('Bobby'));

console.log(`Passed model-season: ${cases} cases`);
