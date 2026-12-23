// The rival of the week in plain Node: who is drawn against whom, and how a week between two of them came out.
import assert from 'node:assert/strict';
import {
  isSeriesTurned,
  pairRivals,
  rivalMeetings,
  rivalOutcome,
  rivalRecords,
  rivalsOf,
  seriesBefore,
} from '../src/model/rival.ts';

const LAST_TUESDAY = 1000;
const ids = (count) => Array.from({length: count}, (_, index) => 'm' + String(index + 1).padStart(2, '0'));
/** `count` members in the order of the standings, who all played last week */
const draw = (count, more = {}) => {
  const all = ids(count);
  return pairRivals({
    week: {id: 's1-w3', number: 3},
    members: all.map((id) => ({id, joinedAt: 1})),
    standings: all.map((memberId, index) => ({memberId, rank: index + 1})),
    bracket: [],
    lastWeek: {opensAt: LAST_TUESDAY},
    recentResults: all.map((memberId) => ({memberId, settledBets: 5})),
    ...more,
  });
};
const words = (pairings) => pairings.map(({memberIds}) => memberIds.join('-')).join(' ');
const pairingsOf = (text) => text.split(' ').map((pair) => ({memberIds: pair.split('-')}));

// neighbours, everyone once; an odd count makes one group of three
assert.equal(words(draw(0)) + words(draw(1)), '');
assert.equal(words(draw(2)), 'm01-m02');
assert.equal(words(draw(3)), 'm01-m02-m03');
assert.equal(words(draw(6)), 'm01-m02 m03-m04 m05-m06');
assert.equal(words(draw(7)), 'm01-m02 m03-m04 m05-m06-m07');

// week after week: nobody meets last week's rival again while there is another, nor anyone far away
for (const count of [2, 3, 4, 5, 6, 7, 12, 49, 50, 100]) {
  let pairings;
  for (let week = 0; week < 5; week++) {
    const last = pairings;
    pairings = draw(count, {lastWeek: {opensAt: LAST_TUESDAY, pairings: last}});
    const drawn = pairings.flatMap(({memberIds}) => memberIds);
    assert.deepEqual(drawn.toSorted(), ids(count).toSorted(), `${count} members, each once`);
    assert.equal(pairings.filter(({memberIds}) => memberIds.length === 3).length, count % 2);
    // three or fewer have nobody else; of five, one of the three has to meet one of them again
    const isAvoidable = count === 4 || count > 5;
    for (const {memberIds} of pairings) {
      const places = memberIds.map((id) => ids(count).indexOf(id));
      assert.ok(Math.max(...places) - Math.min(...places) <= 4, `${memberIds} are neighbours`);
      const again = memberIds.filter((id) => rivalsOf(last, id).some((rival) => memberIds.includes(rival)));
      if (isAvoidable) assert.deepEqual(again, [], `${count} members, week ${week}: ${memberIds} again`);
    }
  }
}
assert.equal(words(draw(4, {lastWeek: {opensAt: 0, pairings: pairingsOf('m01-m02 m03-m04')}})), 'm01-m03 m02-m04');

// the first week is a draw of its own, and the same one when it is run again, whatever order the members are read in
const first = {week: {id: 's1-w1', number: 1}, lastWeek: null, recentResults: []};
const members = ids(20).map((id) => ({id, joinedAt: 1}));
assert.equal(words(draw(20, first)), words(draw(20, {...first, members: members.toReversed()})));
assert.notEqual(words(draw(20, first)), words(draw(20)), 'not by the standings');
assert.notEqual(words(draw(20, first)), words(draw(20, {...first, week: {id: 's2-w1', number: 1}})));

// an empty account is nobody's rival; someone new is, from the first Tuesday after they joined
const played = [1, 2, 4].map((number) => ({memberId: 'm0' + number, settledBets: 1}));
const idle = {memberId: 'm03', settledBets: 0};
assert.equal(words(draw(4, {recentResults: [...played, idle]})), 'm01-m02-m04');
const withLateJoiner = [1, 1, LAST_TUESDAY + 1, 1].map((joinedAt, index) => ({id: ids(4)[index], joinedAt}));
const standings = [1, 2, 4].map((number, index) => ({memberId: 'm0' + number, rank: index + 1}));
assert.equal(words(draw(4, {members: withLateJoiner, standings, recentResults: played})), 'm01-m02 m04-m03');

// in the playoffs: whoever is out of the bracket, those knocked out last week too
const match = (higherSeedId, lowerSeedId, winnerId = null) => ({higherSeedId, lowerSeedId, winnerId});
const semifinals = [match('m01', 'm04'), match('m02', 'm03'), match(null, null)];
assert.equal(words(draw(8, {bracket: semifinals})), 'm05-m06 m07-m08');
const final = [match('m01', 'm04', 'm04'), match('m02', 'm03', 'm02'), match('m02', 'm04')];
assert.equal(words(draw(8, {bracket: final})), 'm01-m03 m05-m06 m07-m08');

// ---- how it came out
const week = (profit, isCounted = true) => ({profit, isCounted});
assert.equal(rivalOutcome(week(50), week(20)), 'won');
assert.equal(rivalOutcome(week(500, false), week(-20)), 'lost', 'a week that counts beats one that does not');
assert.equal(rivalOutcome(week(-20, false), week(-90, false)), 'won');
assert.equal(rivalOutcome(week(20), week(20)), 'tied');

const series = (wins, losses, ties = 0) => ({wins, losses, ties});
assert.deepEqual(seriesBefore(series(3, 2), week(50), week(20)), series(2, 2));
assert.deepEqual(seriesBefore(series(3, 2, 1), week(20), week(20)), series(3, 2, 0));
assert.deepEqual(seriesBefore(series(3, 2), week(50), week(20, false)), series(3, 2), 'both have to count');
assert.ok(isSeriesTurned(series(2, 2), series(3, 2)));
assert.ok(!isSeriesTurned(series(1, 2), series(2, 2)), 'level is not ahead');
assert.ok(!isSeriesTurned(series(0, 0), series(1, 0)), 'the first meeting turns nothing');

const results = ['m01', 'm02'].map((memberId, index) => ({memberId, profit: 10 * index, isCounted: true, wins: 1}));
const pairings = pairingsOf('m01-m02-m03');
const kept = rivalRecords({pairings}, 'm01', results);
assert.deepEqual(kept, [{memberId: 'm02', profit: 10, isCounted: true}], 'someone who left is not told of');
assert.deepEqual(rivalRecords({}, 'm01', results), [], 'a week from before there were rivals');
const weeks = {1: {number: 1, ...week(0), rivals: kept}, 2: {number: 2, ...week(5)}};
assert.deepEqual(rivalMeetings({seasons: {s1: {weeks, end: null}}}, 'm02'), [
  {seasonId: 's1', number: 1, mine: week(0), theirs: kept[0]},
]);
console.log('Passed rival: neighbours, no rematch while there is another, the same draw again, and the verdict');
