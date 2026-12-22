// Run in Node: why a bet won or lost, in words (src/model/reasons.ts), one case per kind of ending.
import assert from 'node:assert/strict';
import {betInWords, pickInWords} from '../src/model/betWords.ts';
import {betReason, legReason, legStandingNow} from '../src/model/reasons.ts';
import {gradeLeg} from '../src/model/settlement.ts';
import {makeGame} from './support/model.js';

// Patriots at Chiefs
const game = (awayScore, homeScore, more = {}) => makeGame('g', {state: 'final', awayScore, homeScore, ...more});
const leg = (marketKind, side, line, more = {}) => ({
  gameId: 'g',
  league: 'nfl',
  marketKind,
  phase: 'pregame',
  side,
  line,
  prop: null,
  gameLabel: 'NE @ KC',
  ...more,
});
const graded = (one, final) => ({...one, result: gradeLeg(one, {...final, players: null})});
const prop = (side, line, stat, result) =>
  leg('playerProp', side, line, {prop: {playerId: 'p', playerName: 'Sam Carter', teamId: 'KC', stat}, result});

for (const [one, final, words] of [
  [leg('spread', 'home', -3.5), game(24, 31), 'Chiefs by 7, and you needed 4'],
  [leg('spread', 'home', -3), game(24, 31), 'Chiefs by 7, and you needed 4'],
  [leg('spread', 'home', -3.5), game(24, 27), 'Chiefs by 3, and you needed 4'],
  [leg('spread', 'home', -3.5), game(31, 24), 'Patriots by 7, and you needed Chiefs by 4'],
  [leg('spread', 'home', -3.5), game(20, 20), 'It ended level, and you needed Chiefs by 4'],
  [leg('spread', 'home', -3), game(24, 27), 'Decided by exactly 3'],
  [leg('spread', 'away', 3.5), game(24, 27), 'Patriots lost by 3, and you had 3.5 points'],
  [leg('spread', 'away', 3.5), game(24, 31), 'Patriots lost by 7, and you had 3.5 points'],
  [leg('spread', 'away', 3.5), game(27, 24), 'Patriots won by 3, and you had 3.5 points'],
  [leg('spread', 'away', 1, {league: 'mlb'}), game(4, 4), 'It ended level, and you had 1 run'],
  [leg('spread', 'home', 0), game(24, 31), 'Chiefs won, 31-24'],
  [leg('moneyline', 'away', null), game(24, 31), 'Patriots lost, 31-24'],
  [leg('moneyline', 'home', null), game(20, 20), 'It ended level, 20-20'],
  [leg('total', 'over', 47.5), game(24, 31), '55 points, and you needed 48'],
  [leg('total', 'over', 47.5), game(20, 21), '41 points, and you needed 48'],
  [leg('total', 'under', 47), game(20, 21), '41 points, and you needed 46 or fewer'],
  [leg('total', 'under', 7.5, {league: 'mlb'}), game(5, 4), '9 runs, and you needed 7 or fewer'],
  [leg('total', 'over', 47), game(20, 27), 'Exactly 47 points'],
])
  assert.equal(legReason(graded(one, final), final), words);

const had = (statValue, one) => ({...one, statValue});
for (const [one, words] of [
  [prop('over', 27.5, 'points', 'won'), 'Sam Carter got to 28 points'],
  [prop('over', 27.5, 'points', 'lost'), 'Sam Carter fell short of 28 points'],
  [prop('yes', 24.5, 'points', 'won'), 'Sam Carter got to 25 points'],
  [prop('under', 27.5, 'points', 'lost'), 'Sam Carter went over 27.5 points'],
  [prop('under', 27, 'points', 'push'), 'Sam Carter finished on exactly 27 points'],
  [prop('yes', null, 'anytimeTouchdown', 'lost'), 'Sam Carter didn’t score'],
  [prop('over', 27.5, 'points', 'void'), 'Sam Carter didn’t play'],
  [prop('yes', null, 'homeRuns', 'won'), 'Sam Carter hit a home run'],
  // with the player's own number, kept since it was graded
  [had(24, prop('over', 27.5, 'points', 'lost')), 'Sam Carter had 24 points, and you needed 28'],
  [had(31, prop('over', 27.5, 'points', 'won')), 'Sam Carter had 31 points, and you needed 28'],
  [had(1, prop('yes', 1.5, 'threes', 'lost')), 'Sam Carter had 1 three, and you needed 2'],
  [had(31, prop('under', 27.5, 'points', 'lost')), 'Sam Carter had 31 points, and you needed 27 or fewer'],
  [had(27, prop('under', 27, 'points', 'push')), 'Sam Carter finished on exactly 27 points'],
  // a number that contradicts the grade is not said
  [had(31, prop('over', 27.5, 'points', 'lost')), 'Sam Carter fell short of 28 points'],
])
  assert.equal(legReason(one, game(24, 31)), words);

const chiefs = (result) => leg('spread', 'home', -3.5, {result});
assert.equal(legReason(chiefs('void'), makeGame('g', {state: 'postponed'})), 'NE @ KC was postponed');
assert.equal(
  legReason({...chiefs('void'), phase: 'live'}, game(24, 31)),
  'Placed after the score, so it was called off',
);
// baseball: cut short, or not in the lineup
const short = game(2, 5, {isShortened: true});
const inBaseball = (one) => ({...one, league: 'mlb'});
for (const [one, words] of [
  [graded(inBaseball(leg('spread', 'home', -1.5)), short), 'NE @ KC ended before nine innings'],
  [graded(inBaseball(leg('total', 'under', 8.5)), short), 'NE @ KC ended before nine innings'],
  [graded(inBaseball(leg('total', 'over', 6.5)), short), '7 runs, and you needed 7'],
  [graded(inBaseball(leg('moneyline', 'home', null)), short), 'Chiefs won, 5-2'],
  [inBaseball(prop('over', 1.5, 'hits', 'void')), 'NE @ KC ended before nine innings'],
])
  assert.equal(legReason(one, short), words);
const benched = inBaseball(prop('over', 1.5, 'hits', 'void'));
assert.equal(legReason(benched, game(2, 5)), 'Sam Carter wasn’t in the starting lineup');
assert.equal(legReason({...benched, phase: 'live'}, game(2, 5)), 'Sam Carter didn’t play');
// a score that contradicts the grade, or none at all, is never explained
assert.equal(legReason(chiefs('lost'), game(24, 31)), 'Graded a loss');
assert.equal(legReason(chiefs('won'), null), 'Graded a win');

const gameById = () => game(24, 27);
const parlay = (status, ...results) => betReason({status, legs: results.map(chiefs)}, gameById);
assert.equal(parlay('won', 'won', 'won', 'won'), 'All 3 legs hit');
assert.equal(parlay('won', 'won', 'won'), 'Both legs hit');
assert.equal(parlay('won', 'won', 'won', 'push'), '2 of 3 legs hit, and the rest dropped off the ticket');
assert.equal(parlay('lost', 'won', 'lost', 'open'), '1 of 3 legs hit. Chiefs by 3, and you needed 4');
assert.equal(parlay('push', 'push', 'void'), 'No leg won and none lost');
assert.equal(parlay('void', 'void', 'void'), 'Every leg was called off');
assert.equal(
  betReason({status: 'rejected', legs: [chiefs('open')]}, gameById),
  'The line locked before your bet was in',
);

// ---- while the game is on
const now = game(17, 20, {state: 'live'});
for (const [one, words] of [
  [leg('spread', 'home', -2.5), 'Covering by 0.5'],
  [leg('spread', 'home', -3), 'On the number'],
  [leg('spread', 'home', -6.5), 'Short by 3.5'],
  [leg('moneyline', 'away', null), 'Behind by 3'],
  [leg('total', 'over', 47.5), 'Needs 11 more points'],
  [leg('total', 'over', 36.5), 'Over, with 37 points'],
  [leg('total', 'under', 38.5), 'Room for 1 more point'],
  [leg('total', 'under', 36.5), 'Went over, with 37 points'],
  [prop('over', 27.5, 'points', 'open'), null],
])
  assert.equal(legStandingNow(one, now), words);
assert.equal(legStandingNow(leg('moneyline', 'home', null), makeGame('g')), null);
// ---- before the game: what a pick needs, in words
const named = (label, ...rest) => leg(...rest.slice(0, 3), {label, ...rest[3]});
for (const [one, words] of [
  [named('Eagles -4.5', 'spread', 'home', -4.5), 'Eagles must win by 5 or more.'],
  [named('Eagles -4', 'spread', 'home', -4), 'Eagles must win by 5 or more. Winning by exactly 4 is a push.'],
  [named('Eagles -0.5', 'spread', 'home', -0.5), 'Eagles must win.'],
  [named('Trail Blazers +3.5', 'spread', 'away', 3.5), 'Trail Blazers must win, or lose by 3 or fewer.'],
  [named('Bears +3', 'spread', 'away', 3), 'Bears must win, or lose by 2 or fewer. Losing by exactly 3 is a push.'],
  [named('Bears +1.5', 'spread', 'away', 1.5), 'Bears must win, or lose by 1.'],
  [named('Bears +1', 'spread', 'away', 1), 'Bears must win or tie. Losing by exactly 1 is a push.'],
  [named('Bears +0.5', 'spread', 'away', 0.5), 'Bears must win or tie.'],
  [named('Bears PK', 'spread', 'away', 0), 'Bears must win. A tie is a push.'],
  [named('Bears to win', 'moneyline', 'away', null), 'Bears must win. A tie is a push.'],
  [named('Red Sox to win', 'moneyline', 'away', null, {league: 'mlb'}), 'Red Sox must win.'],
  [named('Over 48.5', 'total', 'over', 48.5), 'Both teams together: 49 or more points.'],
  [named('Over 48', 'total', 'over', 48), 'Both teams together: 49 or more points. Exactly 48 is a push.'],
  [named('Under 8.5', 'total', 'under', 8.5, {league: 'mlb'}), 'Both teams together: 8 or fewer runs.'],
  [
    named('Under 8', 'total', 'under', 8, {league: 'mlb'}),
    'Both teams together: 7 or fewer runs. Exactly 8 is a push.',
  ],
  [prop('over', 24.5, 'points'), 'Sam Carter needs at least 25 points.'],
  [prop('over', 24, 'points'), 'Sam Carter needs at least 25 points. Exactly 24 is a push.'],
  [prop('yes', 24.5, 'points'), 'Sam Carter needs at least 25 points.'],
  [prop('yes', 25, 'points'), 'Sam Carter needs at least 25 points.'],
  [prop('over', 0.5, 'homeRuns'), 'Sam Carter needs at least 1 home run.'],
  [prop('under', 1.5, 'rebounds'), 'Sam Carter must finish with 1 rebound or fewer.'],
  [prop('under', 0.5, 'threes'), 'Sam Carter must finish with no threes.'],
  [prop('under', 5, 'strikeouts'), 'Sam Carter must finish with 4 strikeouts or fewer. Exactly 5 is a push.'],
  [prop('over', 41.5, 'pointsReboundsAssists'), 'Sam Carter needs at least 42 points, rebounds and assists.'],
  [prop('yes', null, 'anytimeTouchdown'), 'Sam Carter must score a touchdown.'],
  [prop('yes', null, 'homeRuns'), 'Sam Carter must hit a home run.'],
])
  assert.equal(pickInWords(one), words);

// the words and the grade never disagree: every margin against every line from -8 to 8
function gradeByWords(words, lead) {
  const push = words.match(/(Winning|Losing) by exactly (\d+) is a push|A tie is a push/);
  const pushAt = push ? (push[1] ? Number(push[2]) * (push[1] === 'Winning' ? 1 : -1) : 0) : null;
  if (lead === pushAt) return 'push';
  const winBy = Number(words.match(/must win by (\d+)/)?.[1] ?? 1);
  const loseBy = words.includes('or tie') ? 0 : Number(words.match(/or lose by (\d+)/)?.[1] ?? -1);
  return lead >= winBy || (loseBy >= 0 && lead <= 0 && -lead <= loseBy) ? 'won' : 'lost';
}
for (let line = -8; line <= 8; line += 0.5)
  for (let lead = -10; lead <= 10; lead++) {
    const one = named(`Chiefs ${line}`, 'spread', 'home', line);
    const final = {...game(20, 20 + lead), players: null};
    assert.equal(
      gradeByWords(pickInWords(one), lead),
      gradeLeg(one, final),
      `${line}, by ${lead}: ${pickInWords(one)}`,
    );
  }
assert.equal(
  betInWords([prop('yes', 25, 'points'), prop('yes', 5, 'threes')]),
  'Both picks must win. A push drops off and the rest decide.',
);
assert.match(betInWords([1, 2, 3].map(() => prop('yes', 25, 'points'))), /^All 3 picks must win\./);

console.log('Passed model-reasons: every ending has its words, and none contradicts its score');
