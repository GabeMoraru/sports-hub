// The ESPN adapters' parsers in plain Node, on small trimmed samples of its answers (test/fixtures/espn-*.json), and the
// sanity checks every market passes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRealFeeds} from '../functions/src/realFeeds.ts';
import {
  arePricesSane,
  carryOver,
  createEspn,
  parseAmericanPrice,
  parseBasketballSituation,
  parseBoxScore,
  parsePlayed,
  parseGameOdds,
  parsePlays,
  parseProps,
  parseRoster,
  parseScoreboard,
  statsSoFar,
} from '../functions/src/feeds/index.ts';

const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url)));
const prices = (market) => market.selections.map((s) => [s.side, s.line, s.price]);

// scoreboard
const games = parseScoreboard('ncaab', fixture('espn-scoreboard-ncaab'));
const byState = Object.fromEntries(games.toReversed().map((game) => [game.state, game]));
assert.ok(games.some((game) => game.clockLabel === 'Halftime'));
assert.equal(byState.live.clockLabel, 'H2 1:39');
assert.deepEqual([byState.live.homeScore, byState.live.awayScore], [47, 71]);
assert.equal(byState.live.home.location, 'Missouri State');
assert.match(byState.live.home.color, /^#[0-9a-f]{6}$/);
assert.equal(byState.scheduled.homeScore, null);
assert.equal(byState.scheduled.clockLabel, '');
assert.equal(byState.canceled.clockLabel, 'Canceled');
assert.match(byState.final.clockLabel, /^Final/);
assert.throws(() => parseScoreboard('nba', {}), /no events/);

// the situation: what is sure is shown, and anything odd is nothing
const liveEvent = fixture('espn-scoreboard-ncaab').events.find((one) => one.competitions[0].status.type.state === 'in');
function situationOf(league, situation, clock = {}) {
  const event = structuredClone(liveEvent);
  const [competition] = event.competitions;
  Object.assign(competition.status, {period: 3, displayClock: '4:12'});
  Object.assign(competition.status.type, {shortDetail: '4:12 - 3rd', detail: '4:12 - 3rd'}, clock);
  competition.competitors.forEach(({homeAway, team}) => {
    Object.assign(team, homeAway === 'home' ? {id: '16', abbreviation: 'MIN'} : {id: '8', abbreviation: 'DET'});
  });
  competition.situation = situation;
  const [game] = parseScoreboard(league, {events: [event]});
  assert.equal(game.state, 'live', 'an odd situation never costs the game');
  return game.situation;
}
const drive = {
  down: 2,
  distance: 7,
  yardLine: 66,
  possession: '16',
  possessionText: 'DET 34',
  isRedZone: false,
  homeTimeouts: 2,
  awayTimeouts: 3,
};
const secondAndSeven = {kind: 'football', possession: 'home', down: 2, distance: 7, yardLine: 66};
assert.deepEqual(situationOf('nfl', drive), {...secondAndSeven, homeTimeouts: 2, awayTimeouts: 3});
assert.deepEqual(situationOf('ncaaf', {...drive, homeTimeouts: -1, awayTimeouts: undefined}), secondAndSeven);
for (const [why, odd] of Object.entries({
  'a kickoff': {down: 0, distance: 0},
  'a try': {down: -1},
  'nobody has the ball': {possession: undefined},
  'somebody else’s ball': {possession: '99'},
  'the words say another spot': {possessionText: 'MIN 34'},
  'off the field': {yardLine: 100},
  'not a number': {yardLine: '66'},
}))
  assert.equal(situationOf('nfl', {...drive, ...odd}), undefined, why);
for (const junk of [undefined, null, 'x', [], {lastPlay: {}}]) assert.equal(situationOf('nfl', junk), undefined);
assert.equal(
  situationOf('nfl', drive, {
    name: 'STATUS_HALFTIME',
    description: 'Halftime',
    shortDetail: 'Halftime',
    detail: 'Halftime',
  }),
  undefined,
);
const athlete = (shortName) => ({playerId: 1, athlete: {shortName}});
const inning = {shortDetail: 'Bot 6th', detail: 'Bottom 6th'};
const pitch = {balls: 2, strikes: 1, outs: 1, onFirst: true, onSecond: false, onThird: {athlete: {}}};
assert.deepEqual(situationOf('mlb', {...pitch, batter: athlete('R. Quist'), pitcher: athlete('W. Lockhart')}, inning), {
  kind: 'baseball',
  onFirst: true,
  onSecond: false,
  onThird: true,
  balls: 2,
  strikes: 1,
  outs: 1,
  batter: 'R. Quist',
  pitcher: 'W. Lockhart',
});
assert.equal(situationOf('mlb', pitch, inning).batter, undefined);
assert.equal(situationOf('mlb', {...pitch, outs: 3}, inning), undefined, 'the sides are changing');
assert.equal(situationOf('mlb', pitch, {shortDetail: 'Mid 6th', detail: 'Middle 6th'}), undefined);
assert.equal(situationOf('nba', drive), undefined);
// the NBA's has its own address
const fouls = (teamFoulsCurrent, foulsToGive, bonusState) => ({
  teamFouls: 9,
  teamFoulsCurrent,
  foulsToGive,
  bonusState,
});
const court = {
  homeTimeouts: {timeoutsCurrent: 1, timeoutsRemainingCurrent: 6},
  awayTimeouts: {timeoutsCurrent: 0, timeoutsRemainingCurrent: 7},
  homeFouls: fouls(3, 1, 'DOUBLE'),
  awayFouls: fouls(4, 0, 'NONE'),
};
assert.deepEqual(parseBasketballSituation(court), {
  kind: 'basketball',
  homeFouls: 3,
  awayFouls: 4,
  isHomeInBonus: true,
  isAwayInBonus: false,
  homeTimeouts: 6,
  awayTimeouts: 7,
});
assert.ok(parseBasketballSituation({...court, homeFouls: fouls(3, 1)}).isHomeInBonus, 'without the word');
for (const odd of [null, {}, {...court, homeFouls: null}, {...court, awayFouls: fouls(0, 0)}])
  assert.equal(parseBasketballSituation(odd), null);

// game lines
const oddsSample = fixture('espn-odds-live');
const markets = parseGameOdds('ncaab', 'g1', oddsSample, 1000);
const market = (id) => markets.find((m) => m.id === id);
assert.deepEqual(prices(market('g1:spread')), [
  ['away', -9.5, -108],
  ['home', 9.5, -112],
]);
assert.deepEqual(prices(market('g1:total')), [
  ['over', 133.5, -115],
  ['under', 133.5, -105],
]);
assert.equal(market('g1:moneyline').status, 'open');
assert.equal(market('g1:spread:live').status, 'open');
// the live moneyline is off the board on both sides
assert.equal(market('g1:moneyline:live').status, 'suspended');
assert.deepEqual(market('g1:moneyline:live').selections, []);
const oneSideGone = structuredClone(oddsSample);
oneSideGone.items[1].awayTeamOdds.spreadOdds = null;
assert.equal(
  parseGameOdds('ncaab', 'g1', oneSideGone, 1000).find((m) => m.id === 'g1:spread:live').status,
  'suspended',
);
const absurd = structuredClone(oddsSample);
absurd.items[0].overUnder = 13.5;
absurd.items[0].homeTeamOdds.spreadOdds = 250;
const absurdMarkets = parseGameOdds('ncaab', 'g1', absurd, 1000);
assert.equal(absurdMarkets.find((m) => m.id === 'g1:total').status, 'suspended');
assert.equal(absurdMarkets.find((m) => m.id === 'g1:spread').status, 'suspended');

// movedAt stays while nothing moves, and a lock keeps the last line under it
const later = parseGameOdds('ncaab', 'g1', oddsSample, 2000).find((m) => m.id === 'g1:spread');
assert.equal(carryOver(market('g1:spread'), later).movedAt, 1000);
assert.equal(carryOver(market('g1:spread'), {...later, selections: []}).selections.length, 2);

assert.ok(arePricesSane(-110, -110));
assert.ok(!arePricesSane(120, 120), 'no margin');
assert.ok(!arePricesSane(-200, -200), 'too much margin');
assert.equal(parseAmericanPrice('EVEN'), 100);
assert.equal(parseAmericanPrice('-50'), null);
assert.equal(parseAmericanPrice(''), null);

// props: the over comes first and nothing says so
const roster = parseRoster('9', {athletes: [{id: '1966', displayName: 'First Player'}]}).concat(
  parseRoster('8', {athletes: [{position: 'guard', items: [{id: '2581018', displayName: 'Second Player'}]}]}),
);
const propsSample = fixture('espn-props');
const props = parseProps('g2', [propsSample], roster, 1000);
const points = props.find((m) => m.id === 'g2:playerProp:1966:points:17.5');
assert.deepEqual(prices(points), [
  ['over', 17.5, -114],
  ['under', 17.5, -111],
]);
assert.equal(points.status, 'open');
assert.equal(points.prop.teamId, '9');
assert.ok(
  props.every((m) => m.kind === 'playerProp' && m.selections.length === 2),
  'milestones are left out',
);
// a third row for the same number means the pairing cannot be trusted; a stranger is not offered
const tripled = {items: [...propsSample.items, propsSample.items[0]]};
assert.ok(!parseProps('g2', [tripled], roster, 1000).some((m) => m.id === points.id));
assert.deepEqual(parseProps('g2', [propsSample], [], 1000), []);
const homeRun = {
  athlete: {$ref: 'x/athletes/1966?lang=en'},
  type: {id: '240', name: 'Home Runs Milestones'},
  odds: {american: {value: '+630'}},
  current: {target: {value: 1}},
};
const [yes] = parseProps('g3', [{items: [homeRun]}], roster, 1000);
assert.deepEqual(prices(yes), [['yes', null, 630]]);
assert.equal(yes.id, 'g3:playerProp:1966:homeRuns:0.5');

// box scores
const nba = parseBoxScore('nba', fixture('espn-summary-nba'));
assert.ok(nba.isFinal);
assert.deepEqual(nba.players['6583'].stats, {
  points: 23,
  rebounds: 9,
  assists: 3,
  threes: 0,
  pointsReboundsAssists: 35,
});
assert.deepEqual(nba.players['2581184'], {played: false, stats: {}});
const nfl = parseBoxScore('nfl', fixture('espn-summary-nfl')).players;
assert.equal(nfl['3046779'].stats.passingYards, 167);
assert.equal(nfl['4429795'].stats.anytimeTouchdown, 2);
assert.equal(nfl['4426388'].stats.receptions, 6);
assert.equal(nfl['3046779'].stats.anytimeTouchdown, 0, 'passing is not scoring');
const mlbSample = fixture('espn-summary-mlb');
const mlb = parseBoxScore('mlb', mlbSample).players;
assert.deepEqual(mlb['4917869'].stats, {hits: 2, homeRuns: 0, totalBases: 3});
assert.deepEqual(mlb['40937'].stats, {strikeouts: 3});
assert.ok(!('totalBases' in parseBoxScore('mlb', {...mlbSample, plays: []}).players['4917869'].stats));
// a baseball game over early: only when the inning and the words agree
function finalOf(league, period, shortDetail, state = 'post') {
  const event = structuredClone(liveEvent);
  const {status} = event.competitions[0];
  status.period = period;
  Object.assign(status.type, {
    state,
    completed: state === 'post',
    name: 'STATUS_FINAL',
    shortDetail,
    detail: shortDetail,
  });
  return parseScoreboard(league, {events: [event]})[0];
}
assert.equal(finalOf('mlb', 6, 'Final/6').state, 'final');
assert.deepEqual(
  [5, 6, 7, 8].map((inning) => finalOf('mlb', inning, 'Final/' + inning).isShortened),
  Array(4).fill(true),
);
for (const [league, period, words, state] of [
  ['mlb', 9, 'Final'],
  ['mlb', 11, 'Final/11'],
  ['mlb', 7, 'Final'],
  ['mlb', 9, 'Final/7'],
  ['mlb', undefined, 'Final/7'],
  ['mlb', 6, 'Bot 6th', 'in'],
  ['nba', 5, 'Final/5'],
])
  assert.ok(!('isShortened' in finalOf(league, period, words, state)), `${league} ${period} ${words}`);

// who started a baseball game, and who had left it: a made-up team that adds up, then ones that don't
function lineupOf(change = {}) {
  const man = (id, starter, active) => ({athlete: {id}, starter, active, stats: ['1']});
  const batters = Array.from({length: 9}, (_, index) => man('b' + index, true, index !== 0));
  const group = (type, athletes) => ({type, keys: [type === 'batting' ? 'hits' : 'strikeouts'], athletes});
  const teams = {
    batting: [...batters, man('pinchHitter', false, true)],
    pitching: [man('ace', true, false), man('reliever', false, true)],
    ...change,
  };
  const statistics = [group('batting', teams.batting), group('pitching', teams.pitching)];
  const {players} = parseBoxScore('mlb', {boxscore: {players: [{statistics}]}});
  return (id) => [players[id]?.isStarter, players[id]?.isOut];
}
const lineup = lineupOf();
assert.deepEqual(['b0', 'b1', 'pinchHitter', 'ace', 'reliever'].map(lineup), [
  [true, true],
  [true, false],
  [false, false],
  [true, true],
  [false, false],
]);
const noStarter = lineupOf({pitching: [{athlete: {id: 'reliever'}, starter: false, active: true, stats: ['1']}]});
assert.deepEqual(noStarter('pinchHitter'), [undefined, false], 'nobody pitched first: who started is not known');
const twoWay = {athlete: {id: 'b1'}, starter: true, active: false, stats: ['1']};
const both = lineupOf({pitching: [twoWay, {athlete: {id: 'reliever'}, starter: false, active: true, stats: ['1']}]});
assert.deepEqual(both('b1'), [true, false], 'done pitching, still batting');
assert.ok(!('isStarter' in mlb['4917869']), 'a box score that says nothing');

// so far: who has not come on yet is left out, except in football, where it means nothing yet
const soFar = (league, name, ids) => statsSoFar(league, parseBoxScore(league, fixture(name)), ids);
assert.equal(soFar('nba', 'espn-summary-nba', ['6583', '2581184'])['6583'].points, 23);
assert.deepEqual(Object.keys(soFar('nba', 'espn-summary-nba', ['6583', '2581184', '1'])), ['6583']);
assert.equal(soFar('nfl', 'espn-summary-nfl', ['1'])['1'].receptions, 0);
assert.deepEqual(statsSoFar('nfl', {players: {}}, ['1']), {}, 'no box score yet');
// who played: the NFL marks who sat out, a college roster lists everyone and marks nobody
const nflRoster = [
  {playerId: 7, didNotPlay: true, valid: false},
  {playerId: 8, didNotPlay: false, valid: true},
];
assert.deepEqual(parsePlayed({entries: nflRoster}), ['8']);
const collegeRoster = [{playerId: 7}, {playerId: 8, valid: true}, {playerId: 9, statistics: {}}].map((entry) => ({
  didNotPlay: false,
  valid: false,
  ...entry,
}));
assert.deepEqual(parsePlayed({entries: collegeRoster}), ['8', '9']);
// a prop on someone who sat out is void and not a zero, whether a roster lists them or not
{
  const summary = JSON.stringify(fixture('espn-summary-nfl'));
  let roster = collegeRoster;
  const feeds = createRealFeeds({
    fetch: async (url) => {
      const body = url.includes('/roster') ? {entries: roster} : JSON.parse(summary);
      return {ok: true, status: 200, json: async () => body};
    },
    now: () => 1000,
    sgoApiKey: () => '',
  });
  const football = {id: '1', league: 'ncaaf', home: {id: '1'}, away: {id: '2'}};
  const didNotPlay = async () => (await feeds.boxScore(football, ['7', '8', '404', '3046779'])).didNotPlay;
  assert.deepEqual(await didNotPlay(), ['7', '404']);
  roster = collegeRoster.slice(0, 1);
  assert.equal(await didNotPlay(), null, 'a roster nobody has played on is not filled in yet');
}

// plays, both shapes
const basketballPlays = parsePlays(fixture('espn-summary-nba'));
assert.equal(basketballPlays.length, 6);
assert.equal(basketballPlays[1].isScoring, true);
assert.equal(basketballPlays[1].at, Date.parse('2026-12-20T20:11:29Z'));
assert.equal(parsePlays(fixture('espn-summary-nfl')).length, 3, 'the current drive repeats a play');

// the fetch layer: every address is new, so a cached copy is never read
const urls = [];
const espn = createEspn({
  now: () => 5,
  fetch: async (url) => {
    urls.push(url);
    return {ok: true, status: 200, json: async () => ({items: []})};
  },
});
await espn.gameOdds('nba', '1');
await espn.gameOdds('nba', '1');
assert.equal(new Set(urls).size, 2);
const failing = createEspn({fetch: async () => ({ok: false, status: 503, json: async () => null})});
await assert.rejects(failing.scoreboard('nfl'), {status: 503});

console.log(`Passed feeds: ESPN scoreboard, lines, ${props.length} props, box scores and plays`);
