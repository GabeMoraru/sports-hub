// The Plate, in plain Node: who plays for it, how it is ranked, and what it leaves in a trophy case.
import assert from 'node:assert/strict';
import {pastSeasons, playoffHonours, seasonEnd, seasonHonours} from '../src/model/honours.ts';
import * as plates from '../src/model/plate.ts';
import {recapBeats} from '../src/model/recapWords.ts';
import {weekRecaps} from '../src/model/recap.ts';
import {createBracket, playRound, playWeek, rankStandings} from '../src/model/season.ts';

const {plateStandings, plateWinnerOf, plateAsItStands, isPlateContender, hasPlate, isPlayoffWeek} = plates;
let cases = 0;
const same = (actual, expected, what) => (cases++, assert.deepEqual(actual, expected, what));

const summary = (memberId, profit, settledBets = 5) => ({
  memberId,
  profit,
  settledBets,
  countingChips: settledBets * 150,
});
/** everyone's week: profits by name; null: missed */
const week = (number, profits) =>
  playWeek(
    `s1-w${number}`,
    Object.entries(profits).map(([id, profit]) => (profit === null ? summary(id, 0, 0) : summary(id, profit))),
  );
const placesOf = (plate) => plate.map(({memberId, place}) => [memberId, place]);

// ---- seven members, a bracket of four: a b c d, and e f g outside
const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const regular = rankStandings(IDS, week(7, {a: 700, b: 600, c: 500, d: 400, e: 300, f: 200, g: 100}));
const seeds = ['a', 'b', 'c', 'd'];
const start = createBracket('s1', seeds);
const contendersOf = (bracket) => IDS.filter((id) => isPlateContender(bracket, id));

const before = plateStandings(IDS, start, [], regular);
same(
  placesOf(before),
  [
    ['e', null],
    ['f', null],
    ['g', null],
  ],
  'nobody has a place before a week has counted',
);
same(contendersOf(start), ['e', 'f', 'g']);

// the semifinals: a beats d, b beats c. g has the best week of all outside
const first = week(8, {a: 500, b: 400, c: 300, d: 200, e: -100, f: 50, g: 600});
const semis = playRound(start, seeds, 1, first);
const halfway = plateStandings(IDS, semis, first, regular, before);
same(
  placesOf(halfway),
  [
    ['g', 1],
    ['c', 2],
    ['d', 3],
    ['f', 4],
    ['e', 5],
  ],
  'whoever went out joins, with the week that put them out',
);
same(plateWinnerOf(halfway, semis), null, 'nobody has won it before the final is settled');

// the last week: d wins it, g misses it (40%)
const second = week(9, {a: 100, b: 50, c: -200, d: 900, e: 0, f: 10, g: null});
const over = playRound(semis, seeds, 2, second);
const results = [...first, ...second];
const final = plateStandings(IDS, over, results, regular, halfway);
same(
  final.map(({memberId}) => memberId),
  ['g', 'd', 'f', 'c', 'e'],
  'a missed week is 40%, as in the season',
);
same(contendersOf(over), ['c', 'd', 'e', 'f', 'g'], 'the finalists are never in it');
same([final[1].previousPlace, final[0].previousPlace], [3, 1]);
same(plateWinnerOf(final, over), 'g');
same(Math.round(final.find(({memberId}) => memberId === 'd').weekShares * 1e6), 1333333);

// ---- the last week as it stands is the last week as it ends
const live = (results_) =>
  results_.map(({memberId, profit, isCounted, settledBets, wins, losses, ties}) => ({
    ...{memberId, profit, place: null, isTied: false, won: settledBets, lost: 0, pushed: 0, open: 0},
    ...{chips: 0, riding: 0, record: {wins, losses, ties}, canCount: isCounted},
  }));
const comparable = (plate) => plate.map((row) => ({...row, weekShares: Math.round(row.weekShares * 1e9)}));
same(comparable(plateAsItStands(halfway, live(second))), comparable(final));
const hidden = live(second).map((row) => (row.memberId === 'f' ? {...row, profit: null} : row));
same(plateAsItStands(halfway, hidden), null, 'one week not known: no places rather than wrong ones');
same(
  plateAsItStands(
    halfway,
    live(second).filter(({memberId}) => memberId !== 'g'),
  ).length,
  4,
  'an account removed',
);

// ---- a week that does not count wins nothing
const idle = plateStandings(IDS, start, week(8, {...{a: 1, b: 1, c: 1, d: 1}, e: null, f: -900, g: null}), regular);
same(
  placesOf(idle),
  [
    ['f', 1],
    ['e', null],
    ['g', null],
  ],
  'one bad week that counted is ahead of none',
);
const nobody = Object.fromEntries(IDS.map((id) => [id, seeds.includes(id) ? 10 : null]));
const quiet = [...week(8, nobody), ...week(9, nobody)];
const quietEnd = playRound(playRound(start, seeds, 1, week(8, nobody)), seeds, 2, week(9, nobody));
const untouched = plateStandings(['a', 'b', 'e', 'f', 'g'], quietEnd, quiet, regular);
same(plateWinnerOf(untouched, quietEnd), null, 'and nobody wins it when nobody played');

// ---- ties go as the season's do: profit, best week, then the regular season
const even = week(8, {a: 9, b: 8, c: 7, d: 6, e: 5, f: 5, g: 5});
same(
  plateStandings(IDS, start, even, regular).map(({memberId}) => memberId),
  ['e', 'f', 'g'],
);

// ---- someone who joined for the last week: the one before it is a missed one
const newcomer = [...first, ...week(9, {a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, new: 1000})];
const joined = plateStandings([...IDS, 'new'], over, newcomer, regular).find(({memberId}) => memberId === 'new');
same(Math.round(joined.weekShares * 1e6), 1.4e6);

// ---- few members
same(
  [2, 3, 4, 5].map((members) => hasPlate(start, members)),
  [false, false, true, true],
);
same(hasPlate([], 20), false, 'no bracket, no Plate');
same(plateStandings(['a', 'b', 'c'], createBracket('s1', ['a', 'b']), [], regular), []);
const four = ['a', 'b', 'c', 'd'];
const fourWeek = week(8, {a: 4, b: 3, c: 2, d: 1});
same(plateStandings(four, start, [], regular), [], 'four in a bracket of four: nobody is out yet');
same(
  plateStandings(four, playRound(start, seeds, 1, fourWeek), fourWeek, regular).map(({memberId}) => memberId),
  ['c', 'd'],
  'then the two who lost the semifinals',
);

// ---- week ids
same(
  ['s1-w7', 's1-w8', 's1-w10', 's11-w8', 's2-w8'].map((id) => isPlayoffWeek(id, 's1')),
  [false, true, true, false, false],
);

// ---- the trophy case: the last place is the cup's or the Plate's
const lastHonour = (id, bracket, plate) => {
  const {kind, isEarned} = seasonHonours([], playoffHonours(id, bracket, plate)).at(-1);
  return [kind, isEarned];
};
same(lastHonour('g', over, final), ['plate', true]);
same(lastHonour('e', semis, halfway), ['plate', false], 'what there is to win now');
same(lastHonour('e', over, final), ['champion', false]);
same(lastHonour('a', semis, halfway), ['champion', false]);
const end = seasonEnd('d', IDS, over, final);
same(end.plateWinnerId, 'g');
const historyOf = (memberId, more = {}) => ({memberId, seasons: {s1: {weeks: {}, end: {...end, ...more}}}});
same(
  pastSeasons(historyOf('g'), 's2')[0].honours.map(({kind}) => kind),
  ['plate', 'playoffs'],
);
const {plateWinnerId: _, ...old} = end;
same(
  pastSeasons({memberId: 'd', seasons: {s0: {weeks: {}, end: old}}}, 's2')[0].honours.map(({kind}) => kind),
  ['playoffs'],
);

// ---- the recap: the week that put someone out is told as that, the ones after it by the Plate
const told = (results_, round, bracket, plate, isSeasonOver) => {
  const inputs = {
    bettingClosesAt: Infinity,
    bets: [],
    games: [],
    standings: regular,
    results: results_,
    playoffRound: round,
    bracket,
    plate,
  };
  const recaps = weekRecaps({...inputs, isSeasonOver});
  return (id) => recapBeats(recaps.get(id), (one) => one).find(({kind}) => kind === 'plate')?.headline;
};
const semisTold = told(first, 1, semis, halfway, false);
same([semisTold('g'), semisTold('d'), semisTold('a')], ['You’re 1st of 5 for the Plate', undefined, undefined]);
const finalTold = told(second, 2, over, final, true);
same(
  [finalTold('g'), finalTold('d'), finalTold('a')],
  ['You won the Plate', 'You finished 2nd for the Plate', undefined],
);
console.log(`plate: ${cases} cases passed`);
