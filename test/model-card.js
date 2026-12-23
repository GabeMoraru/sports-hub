// Today's card, in plain Node: which games are on it, when a pick locks, how it is graded, and what runs and the week come to.
import assert from 'node:assert/strict';
import {isCleanCard, sideTakenBy} from '../src/model/dailyCard.ts';
import * as rules from '../src/model/dailyCardRules.ts';
import {sportsDayAt} from '../src/model/week.ts';
import {HOUR, makeGame, makeMarket, NOW} from './support/model.js';

const {bestEyes, cardAsGamesStand, cardStandings, chooseCardGames, cleanCardsOn, closedCard, playCards} = rules;

// ---- the day: 6:00 to 6:00 in New York, also when its clocks change
const day = sportsDayAt(NOW);
assert.deepEqual([day.id, day.endsAt - day.startsAt], ['2026-10-21', 24 * HOUR]);
assert.equal(
  sportsDayAt(Date.parse('2026-10-22T05:30Z')).id,
  '2026-10-21',
  'half past one at night is still the day before',
);
for (const [noon, hours] of [
  ['2026-10-31T16:00Z', 25],
  ['2026-11-01T17:00Z', 24],
  ['2027-03-13T17:00Z', 23],
  ['2027-03-14T16:00Z', 24],
]) {
  const {startsAt, endsAt} = sportsDayAt(Date.parse(noon));
  assert.equal(endsAt - startsAt, hours * HOUR, noon);
  const clock = new Date(startsAt).toLocaleTimeString('en-US', {timeZone: 'America/New_York'});
  assert.equal(clock, '6:00:00 AM', noon);
}

// ---- which games
const evening = NOW + 7 * HOUR;
const game = (id, league, more = {}) => makeGame(id, {league, startsAt: evening, ...more});
const spread = (id, line, more) => makeMarket(id, 'spread', line, {home: -110, away: -110}, more);
const moneyline = (id, home, away) => makeMarket(id, 'moneyline', null, {home, away});
const choose = (games, markets) => chooseCardGames(games, markets, day, NOW).map(({gameId}) => gameId);
{
  const nba = ['1', '2', '3', '4', '5', '6'].map((id) => game(id, 'nba'));
  const lines = [1.5, -2.5, 3.5, -8.5, 4.5, -1].map((line, index) => spread(String(index + 1), line));
  assert.deepEqual(choose(nba, lines), ['1', '2', '3', '4', '5'], 'half-point lines come before one that can push');
  assert.deepEqual(choose(nba.slice(0, 2), lines), [], 'two games are no card');
  assert.deepEqual(choose([...nba.slice(0, 2), nba[5]], lines), ['1', '2', '6'], 'a whole line fills it up');
  const mixed = [...nba, game('7', 'nfl'), game('8', 'mlb'), game('9', 'mlb')];
  const more = [...lines, spread('7', -9.5), moneyline('8', -120, 100), moneyline('9', -300, 240), spread('9', 1.5)];
  assert.deepEqual(choose(mixed, more), ['1', '2', '3', '7', '8'], 'every league has its closest');
  const card = chooseCardGames(mixed, more, day, NOW);
  assert.equal(card.find(({gameId}) => gameId === '8').homeLine, null, 'baseball is who wins');
  const late = nba.map((one, index) => ({
    ...one,
    ...[{startsAt: NOW + HOUR / 2}, {startsAt: day.endsAt}, {state: 'postponed'}][index],
  }));
  assert.deepEqual(choose(late, lines), ['4', '5', '6'], 'nothing about to start, of tomorrow or called off');
  const closed = lines.map((market) => (market.gameId < '4' ? {...market, status: 'suspended'} : market));
  assert.deepEqual(choose(nba, closed), ['4', '5', '6']);
}

// ---- picks lock and are shown at the start, and only then
const cardOf = (id, games) => ({id, weekId: 's1-w1', postedAt: NOW, endsAt: day.endsAt, games, runsBefore: {}});
const three = ['1', '2', '3'].map((id, index) => game(id, 'nba', {startsAt: evening + index * HOUR}));
const posted = cardOf(day.id, chooseCardGames(three, [spread('1', -3.5), spread('2', 2.5), spread('3', -3)], day, NOW));
const picks = new Map([
  ['ana', {1: 'home', 2: 'away', 3: 'home'}],
  ['ben', {1: 'away', 2: 'away'}],
]);
const stand = (card, games, now) => cardAsGamesStand(card, new Map(games.map((one) => [one.id, one])), picks, now);
{
  assert.deepEqual(stand(posted, three, evening - 1), posted, 'nothing shows a moment before');
  const started = stand(posted, three, evening);
  assert.deepEqual(started.games[0].takers, {home: ['ana'], away: ['ben']});
  assert.equal(started.games[1].takers, null);
  assert.equal(sideTakenBy(started.games[0], 'ben'), 'away');
  const early = stand(posted, [three[0], {...three[1], state: 'live'}], NOW);
  assert.ok(early.games[1].takers, 'a game that starts early locks early');
  const later = {...three[0], startsAt: evening + 5 * HOUR};
  const delayed = stand(posted, [later], evening + 1);
  assert.deepEqual([delayed.games.at(-1).gameId, delayed.games.at(-1).takers], ['1', null], 'a late one stays open');
  assert.ok(
    stand(started, [later], evening + 1).games.some(({takers}) => takers),
    'shown is locked for good',
  );
}

// ---- grading: a push and a called-off game come off the card, and a correction regrades
const final = (one, home, away, more = {}) => ({...one, state: 'final', homeScore: home, awayScore: away, ...more});
const resultsOf = (card) => card.games.map(({result}) => result);
{
  const over = stand(
    posted,
    [final(three[0], 104, 100), final(three[1], 100, 104), final(three[2], 103, 100)],
    day.endsAt,
  );
  assert.deepEqual(resultsOf(over), ['home', 'away', 'off'], 'the third is a push');
  assert.deepEqual(over.games[0].score, {home: 104, away: 100});
  assert.deepEqual(resultsOf(stand(over, [final(three[0], 103, 100)], day.endsAt)), ['away', 'away', 'off']);
  const off = stand(
    posted,
    [
      {...three[0], state: 'postponed'},
      {...three[1], startsAt: day.endsAt + HOUR},
    ],
    NOW,
  );
  assert.deepEqual(resultsOf(off), ['off', 'off', 'open'], 'called off, and moved to tomorrow');
  assert.equal(off.games[0].takers, null, 'it never started: nobody learns who had whom');
  assert.deepEqual(resultsOf(stand(off, [three[0]], NOW)), ['open', 'off', 'open'], 'and back on');
  assert.deepEqual(resultsOf(closedCard(off)), ['off', 'off', 'off']);
  const short = stand(cardOf('x', [{...posted.games[0], league: 'mlb', homeLine: null}]), [
    final(three[0], 3, 1, {league: 'mlb', isShortened: true}),
  ]);
  assert.deepEqual(resultsOf(short), ['home'], 'a winner stands after five innings');
}

// ---- runs, over days: H right, A wrong for whoever took home
const played = (id, taken) =>
  cardOf(
    id,
    taken.map(([home, away, result], index) => ({
      ...posted.games[0],
      gameId: `${id}-${index}`,
      startsAt: NOW + index,
      result,
      takers: {home, away},
    })),
  );
const rowOf = (rows, memberId) => rows.find((row) => row.memberId === memberId);
{
  const cards = [
    played('2026-10-20', [
      [['ana', 'ben'], ['cy'], 'home'],
      [['ana', 'ben'], ['cy'], 'home'],
      [['ana', 'cy'], ['ben'], 'home'],
    ]),
    // ben sits this one out
    played('2026-10-21', [
      [['ana'], [], 'off'],
      [['cy'], ['ana'], 'home'],
      [['ana'], [], 'open'],
    ]),
    played('2026-10-22', [[['ben', 'ana'], ['cy'], 'home']]),
  ];
  const carried = [
    {memberId: 'ana', run: 4, bestRun: 9},
    {memberId: 'dee', run: 6, bestRun: 6},
  ];
  // the order they are read in does not matter
  const {rows, cards: after} = playCards(cards.toReversed(), carried);
  assert.deepEqual(rowOf(rows, 'ana'), {memberId: 'ana', run: 1, bestRun: 9, right: 4, wrong: 1});
  assert.deepEqual(rowOf(rows, 'ben'), {memberId: 'ben', run: 1, bestRun: 2, right: 3, wrong: 1});
  assert.deepEqual(rowOf(rows, 'cy'), {memberId: 'cy', run: 0, bestRun: 2, right: 2, wrong: 3});
  assert.deepEqual(rowOf(rows, 'dee').run, 6, 'a week without playing leaves a run alone');
  assert.deepEqual(after[1].runsBefore, {ana: 7, cy: 1});
  assert.deepEqual(cleanCardsOn(after[0]), ['ana']);
  assert.ok(!isCleanCard(after[1], 'ana') && !isCleanCard(after[2], 'ben'), 'a miss, and too few games');
  assert.deepEqual(playCards(after, carried).cards, after, 'playing it again changes nothing');
}

// ---- the week's best eye: most right, then the higher share right, then shared
{
  const row = (memberId, right, wrong) => ({memberId, right, wrong, run: 0, bestRun: 0});
  const table = cardStandings([row('a', 5, 5), row('b', 5, 2), row('c', 3, 0), row('d', 0, 0), row('e', 5, 2)]);
  assert.deepEqual(
    table.map(({memberId, place, isTied}) => [memberId, place, isTied]),
    [
      ['b', 1, true],
      ['e', 1, true],
      ['a', 3, false],
      ['c', 4, false],
    ],
  );
  assert.deepEqual(bestEyes([row('a', 0, 3)]), [], 'nobody had one right');
}
console.log("Passed today's card: games, locks, grades, runs, the best eye");
