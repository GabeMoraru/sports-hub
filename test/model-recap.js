// The week's recap: what is worked out from the bets and results, and the words of each beat, in plain Node.
import assert from 'node:assert/strict';
import {settledWeek} from '../src/model/honours.ts';
import {newestRecap} from '../src/model/keptRecap.ts';
import {weekRecaps} from '../src/model/recap.ts';
import {MOST_BEATS, recapBeats, weekInALine} from '../src/model/recapWords.ts';
import {payoutOf} from '../src/model/odds.ts';
import {playWeek, rankStandings} from '../src/model/season.ts';
import {settleBet} from '../src/model/settlement.ts';
import {makeFacts, makeGame} from './support/model.js';

let cases = 0;
const same = (actual, expected, what) => (cases++, assert.deepEqual(actual, expected, what));

// Chiefs 27, Patriots 24; Bears 20, Lions 10
const team = (abbreviation, name) => ({...makeGame('x').home, id: abbreviation, abbreviation, name});
const GAMES = [
  makeGame('g1', {state: 'final', homeScore: 27, awayScore: 24}),
  makeGame('g2', {
    ...{state: 'final', homeScore: 10, awayScore: 20},
    ...{home: team('DET', 'Lions'), away: team('CHI', 'Bears')},
  }),
];
const labels = {'g1home-3.5': 'Chiefs -3.5', 'g1home-2.5': 'Chiefs -2.5', 'g1home-4.5': 'Chiefs -4.5'};
const leg = (gameId, marketKind, side, line, price, more = {}) => ({
  ...{gameId, league: 'nfl', marketId: `${gameId}:${marketKind}`, marketKind, phase: 'pregame', side, line, price},
  ...{prop: null, gameLabel: gameId === 'g1' ? 'NE @ KC' : 'CHI @ DET', gameStartsAt: 0, result: 'open'},
  label:
    labels[gameId + side + line] ?? {homenull: 'Lions to win', awaynull: 'Bears to win'}[side + line] ?? side + line,
  ...more,
});
let made = 0;
const bet = (memberId, stake, legs, more = {}) => {
  const id = 'bet' + ++made;
  const open = {
    ...{id, memberId, weekId: 's1-w1', legs, stake, boostPercent: 0, status: 'open', settledAt: null},
    ...{
      isAllIn: false,
      isPractice: false,
      payout: payoutOf(
        stake,
        legs.map(({price}) => price),
      ),
    },
    ...more,
  };
  return settleBet(
    open,
    GAMES.map(({id, homeScore, awayScore}) => makeFacts(id, homeScore, awayScore)),
    made,
  );
};
const chiefs = (line = -2.5) => leg('g1', 'spread', 'home', line, -110);
const bears = leg('g2', 'moneyline', 'away', null, 200);
const lions = leg('g2', 'moneyline', 'home', null, -160);
const nameOf = (id) => id[0].toUpperCase() + id.slice(1);

function tell(bets, members, more = {}) {
  const summaries = members.map((id) =>
    settledWeek(
      id,
      's1-w1',
      bets.filter(({memberId}) => memberId === id),
    ),
  );
  const results = playWeek('s1-w1', summaries);
  const standings = more.standings ?? rankStandings(members, results);
  const inputs = {
    bettingClosesAt: Infinity,
    bets,
    results,
    games: GAMES,
    standings,
    bracket: [],
    playoffRound: null,
    isSeasonOver: false,
  };
  return weekRecaps({...inputs, ...more});
}
const five = (memberId, stake, legs) => Array.from({length: 5}, () => bet(memberId, stake, legs()));
const beatOf = (recap, kind) => recapBeats(recap, nameOf).find((beat) => beat.kind === kind);

const bets = [
  // ana: four Chiefs winners and the Bears: +136 x4 +300
  ...Array.from({length: 4}, () => bet('ana', 150, [chiefs()])),
  bet('ana', 150, [bears]),
  // ben: the same Chiefs a point and a half dearer, all lost but one
  ...Array.from({length: 4}, () => bet('ben', 150, [chiefs(-3.5)])),
  bet('ben', 150, [bears], {isAllIn: true}),
  // cat: everything on the Lions
  ...five('cat', 200, () => [lions]),
  // dan: one bet
  bet('dan', 100, [chiefs()]),
];
const recaps = tell(bets, ['ana', 'ben', 'cat', 'dan', 'eve']);
const [ana, ben, cat, dan, eve] = ['ana', 'ben', 'cat', 'dan', 'eve'].map((id) => recaps.get(id));

// ---- places and people
same([ana.place, ben.place, cat.place, dan.place, eve.place], [1, 2, 3, null, null]);
same([ana.beat, ana.ahead], [['ben', 'cat'], null], 'only weeks that counted are anyone to beat');
same(ben.ahead, {memberId: 'ana', chips: ana.profit - ben.profit});
same(ana.field, [ana.profit, ben.profit, cat.profit]);
same(ana.winner, {memberId: 'ana', profit: ana.profit, pick: 'Bears to win', price: 200});

// ---- the bets that made it and broke it
same([ana.best.picks, ana.best.payout, ana.best.reason], [['Bears to win'], 450, 'Bears won, 20-10']);
same([ana.worst, ben.worst.missedBy, ben.worst.reason], [null, 'half a point', 'Chiefs by 3, and you needed 4']);
same(ben.best.team.abbreviation, 'CHI');
assert.notEqual(ben.swing?.otherPlace, ben.place, 'a swing always moves the place');
same(cat.swing, null, 'no one bet would have moved cat');

// ---- the pick everyone shared: three different lines on one team, a member counted once
same([ana.story.what, ana.story.backers, ana.story.bettors], ['the Chiefs', 3, 4]);
same([ana.story.won, ana.story.lost, ana.story.isMine, cat.story.isMine], [2, 1, true, false]);

// ---- words
same(beatOf(ana, 'story'), {
  kind: 'story',
  lead: 'What everyone was on',
  headline: '3 of 4 had the Chiefs',
  detail: 'It came in for 2 and went down for 1. You and 2 more were on it together.',
  figure: '3 of 4',
});
same(beatOf(ana, 'finish').headline, 'You won the week');
same(beatOf(ana, 'winner'), undefined, 'the winner is not told who won');
same(beatOf(ben, 'finish').headline, 'You finished 2nd of 3');
same(beatOf(cat, 'finish'), {
  kind: 'finish',
  lead: 'Where that left you',
  headline: 'All 1,000 chips, gone',
  detail: 'You finished 3rd of 3. Nobody can say you left any on the table.',
  figure: '3RD',
});
same(beatOf(dan, 'finish').headline, 'This one did not count');
same(beatOf(eve, 'finish').headline, 'You sat this one out');
same([beatOf(eve, 'best'), beatOf(eve, 'worst'), beatOf(eve, 'swing')], [undefined, undefined, undefined]);
same([weekInALine(ben).startsWith('2nd of 3 with '), weekInALine(eve)], [true, 'Sat this one out.']);

// ---- never more than six, never the same bet twice, and never a word that asks for another bet
for (const recap of recaps.values()) {
  const beats = recapBeats(recap, nameOf);
  assert.ok(beats.length <= MOST_BEATS && beats.length > 0);
  for (const {headline, detail} of beats) {
    assert.ok(headline.length <= 60, headline);
    assert.doesNotMatch(headline + detail, /undefined|NaN|null|bet (more|again)|win it back|chase/i);
  }
  const told = beats.filter(({kind}) => /best|worst|swing/.test(kind)).length;
  assert.ok(told <= [recap.best, recap.worst, recap.swing].filter(Boolean).length);
}
const everything = {
  ...ben,
  swing: {...ana.swing, bet: {id: 'other', picks: ['A', 'B'], price: 300}, isWon: true, otherPlace: 3},
};
same(
  recapBeats(everything, nameOf).map(({kind}) => kind),
  ['story', 'worst', 'best', 'finish', 'winner', 'season'],
);
// what the turnover has shown is not told again, unless there is little else
assert.doesNotMatch(
  recapBeats(everything, nameOf, true)
    .map(({kind}) => kind)
    .join(),
  /story/,
);
const little = {...ben, swing: null, best: null, worst: null, winner: null, season: null};
same(
  recapBeats(little, nameOf, true).map(({kind}) => kind),
  ['story', 'finish'],
);

// ---- the season, up, down and still; the tier only as good news until it is final
const season = (rank, previousRank, tier = null) =>
  beatOf({...ana, season: {rank, previousRank, members: 12, isInPlayoffPosition: rank < 5}, tier}, 'season');
same(season(4, 6).headline, 'Up to 4th in the season');
same(season(4, 6).detail, 'From 6th, of 12. That is a playoff place.');
same([season(5, 5).headline, season(7, 5).headline], ['Still 5th in the season', 'Down to 7th in the season']);
const [up, down] = [
  {from: 'gold', to: 'platinum'},
  {from: 'gold', to: 'silver'},
];
assert.match(season(1, 2, {...up, isFinal: false}).detail, /Hold it and you move up to Platinum/);
assert.doesNotMatch(season(9, 2, {...down, isFinal: false}).detail, /Silver/);
assert.match(season(9, 2, {...down, isFinal: true}).detail, /You end the season in Silver/);

// ---- the playoffs
const match = {
  round: 1,
  higherSeedId: 'ana',
  lowerSeedId: 'ben',
  winnerId: 'ana',
  higherSeedProfit: 300,
  lowerSeedProfit: -40,
};
const playoffs = tell(bets, ['ana', 'ben'], {bracket: [match, {...match, round: 2, winnerId: null}], playoffRound: 1});
same(beatOf(playoffs.get('ana'), 'match').headline, 'You knocked out Ben');
same(beatOf(playoffs.get('ben'), 'match').detail, '-40 against +300. You went out in the semifinal.');
same(playoffs.get('ana').season, null);
const final = tell(bets, ['ana', 'ben'], {bracket: [match], playoffRound: 1, isSeasonOver: true});
same(beatOf(final.get('ana'), 'match').headline, 'You won the season');

// ---- the newest one, over a season's end
const at = (number, recap) => ({[number]: {number, recap}});
same(newestRecap({}, 's1'), null);
same(newestRecap({s1: {weeks: {...at(9, ana), ...at(10, ben)}, end: null}}, 's2')?.number, 10);
same(newestRecap({s10: {weeks: at(1, ana), end: null}, s9: {weeks: at(9, ben), end: null}}, 's10')?.seasonId, 's10');
same(newestRecap({s1: {weeks: at(1, undefined), end: null}}, 's1'), null, 'a week from before recaps');

console.log(`recap: ${cases} cases passed`);
