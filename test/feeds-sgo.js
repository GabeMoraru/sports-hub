// The SportsGameOdds adapter and the matching to ESPN, in plain Node. Its terms forbid passing its data on and this
// repository is public: every answer here is made up, in its shape, with invented players and prices.
import assert from 'node:assert/strict';
import {
  createSgo,
  matchGame,
  matchPlayer,
  matchSgoGame,
  parseSgoBudget,
  parseSgoEvent,
  sgoEventsUrl,
} from '../functions/src/feeds/index.ts';

const startsAt = Date.parse('2026-12-27T18:00:00Z');
const team = (id, location, nickname) => ({id, name: `${location} ${nickname}`, location, abbreviation: id});
const game = {
  id: 'g1',
  league: 'ncaaf',
  startsAt,
  home: team('h', 'Fern Valley', 'Otters'),
  away: team('a', 'San José Harbor', 'Gulls'),
};

// games
const other = {league: 'ncaaf', startsAt, homeName: 'Fern Valley', awayName: 'San Jose Harbor Gulls'};
assert.equal(matchGame(other, [game]), game);
assert.equal(matchGame({...other, homeName: other.awayName, awayName: other.homeName}, [game]), game, 'neutral site');
assert.equal(matchGame({...other, homeName: 'Fern Valley Tech Institute'}, [game]), game, 'one known team is enough');
assert.equal(matchGame({...other, startsAt: startsAt + 3_600_000}, [game]), null);
assert.equal(matchGame({...other, league: 'nfl'}, [game]), null);
assert.equal(matchGame({...other, homeName: 'Fern', awayName: 'Harbor'}, [game]), null, 'no partial names');
assert.equal(matchGame({...other, awayName: 'Elsewhere'}, [game, {...game, id: 'g2'}]), null, 'two candidates');

// players
const athlete = (playerId, playerName, teamId = 'h') => ({playerId, playerName, teamId});
const squad = [
  athlete('1', 'D.J. Quill Jr.'),
  athlete('2', 'Amon-Tre St. Ives'),
  athlete('3', 'José Márquez III'),
  athlete('4', 'Cal Bright'),
  athlete('5', 'Cal Bright Jr.'),
  athlete('6', "Ja'Den Oakes"),
];
assert.equal(matchPlayer('DJ Quill', squad)?.playerId, '1');
assert.equal(matchPlayer('Amon Tre St Ives', squad)?.playerId, '2');
assert.equal(matchPlayer('Jose Marquez', squad)?.playerId, '3');
assert.equal(matchPlayer('Jose Marquez Jr', squad), null, 'another suffix is another person');
assert.equal(matchPlayer('Cal Bright Jr', squad)?.playerId, '5');
assert.equal(matchPlayer('Cal Bright', squad)?.playerId, '4');
assert.equal(matchPlayer('JaDen Oakes', squad)?.playerId, '6');
assert.equal(matchPlayer('D. Quill', squad), null);

// an event
const odd = (player, statID, betTypeID, sideID, draftkings) => ({
  [`${statID}-${player}-game-${betTypeID}-${sideID}`]: {
    statID,
    betTypeID,
    sideID,
    periodID: 'game',
    playerID: player,
    byBookmaker: draftkings ? {draftkings} : {otherbook: {available: true, odds: '-110', overUnder: '1.5'}},
  },
});
const offer = (odds, overUnder) => ({available: true, odds, overUnder});
const event = {
  eventID: 'e1',
  status: {startsAt: '2026-12-27T18:00:00.000Z', started: false},
  teams: {
    home: {teamID: 'OTTERS', names: {long: 'Fern Valley'}},
    away: {teamID: 'GULLS', names: {long: 'San Jose Harbor'}},
  },
  players: {
    P1: {name: 'DJ Quill', teamID: 'OTTERS'},
    P2: {name: 'Nobody Known', teamID: 'OTTERS'},
    P3: {name: 'Ja’Den Oakes', teamID: 'OTTERS'},
  },
  odds: {
    ...odd('P1', 'receiving_yards', 'ou', 'over', offer('-115', '44.5')),
    ...odd('P1', 'receiving_yards', 'ou', 'under', offer('-105', '44.5')),
    ...odd('P1', 'touchdowns', 'yn', 'yes', offer('+140')),
    ...odd('P1', 'touchdowns', 'yn', 'no', offer('-180')),
    ...odd('P1', 'rushing_yards', 'ou', 'over', offer('-112', '12.5')),
    ...odd('P1', 'rushing_yards', 'ou', 'under', {available: false, odds: '-118', overUnder: '12.5'}),
    ...odd('P1', 'passing_yards', 'ou', 'over', {available: false, odds: '-110', overUnder: '200.5'}),
    ...odd('P1', 'receiving_receptions', 'ou', 'over', undefined),
    ...odd('P2', 'receiving_yards', 'ou', 'over', offer('-110', '30.5')),
    ...odd('P3', 'receiving_receptions', 'ou', 'over', offer('-160', '2.5')),
  },
};
assert.equal(matchSgoGame('ncaaf', event, [game]), game);
const result = parseSgoEvent('ncaaf', event, game, squad, 1000);
assert.equal(result.matchedPlayers, 2);
assert.deepEqual(result.unmatchedPlayers, ['Nobody Known']);
const byId = Object.fromEntries(result.markets.map((m) => [m.id.replace('g1:playerProp:', ''), m]));
assert.deepEqual(Object.keys(byId).sort(), [
  '1:anytimeTouchdown:0.5',
  '1:receivingYards:44.5',
  '1:rushingYards:12.5',
  '6:receptions:2.5',
]);
assert.equal(byId['1:receivingYards:44.5'].status, 'open');
assert.equal(byId['1:rushingYards:12.5'].status, 'suspended', 'an under that is off takes the over with it');
assert.equal(byId['6:receptions:2.5'].status, 'open', 'DraftKings offers no under at all: one way');
assert.deepEqual(
  byId['1:anytimeTouchdown:0.5'].selections.map((s) => [s.side, s.line, s.price]),
  [['yes', null, 140]],
);
assert.deepEqual(parseSgoEvent('ncaaf', {...event, status: {started: true}}, game, squad, 1000).markets, []);
// SportsGameOdds has home and away the other way round: players still land on their own team
const swapped = {...event, teams: {home: event.teams.away, away: event.teams.home}};
assert.equal(parseSgoEvent('ncaaf', swapped, game, squad, 1000).matchedPlayers, 2);

// requests cost events: only what is asked for, and only the odds that are read
const url = new URL(sgoEventsUrl({league: 'nfl', maximumEvents: 5, eventIds: ['e1']}));
assert.equal(url.searchParams.get('limit'), '1');
assert.equal(url.searchParams.get('bookmakerID'), 'draftkings');
assert.match(url.searchParams.get('oddIDs'), /touchdowns-PLAYER_ID-game-yn-yes/);
assert.throws(() => sgoEventsUrl({league: 'nfl', maximumEvents: 0}));

const usage = {
  data: {
    rateLimits: {
      'per-minute': {'max-requests': 10, 'current-requests': 3},
      'per-month': {'max-entities': 2500, 'current-entities': 2490},
    },
  },
};
assert.deepEqual(parseSgoBudget(usage), {
  eventsUsed: 2490,
  eventsLimit: 2500,
  eventsRemaining: 10,
  requestsRemainingThisMinute: 7,
});
assert.throws(() => parseSgoBudget({}), /no monthly event count/);

let sent;
const sgo = createSgo({
  apiKey: 'test-key',
  fetch: async (address, init) => {
    sent = init.headers;
    return {ok: true, status: 200, json: async () => ({data: [event]})};
  },
});
assert.equal((await sgo.events({league: 'ncaaf', maximumEvents: 1})).events.length, 1);
assert.deepEqual(sent, {'x-api-key': 'test-key'});

console.log('Passed feeds-sgo: matching, prices and budget');
