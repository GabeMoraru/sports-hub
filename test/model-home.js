// What Home shows and in which order, in plain Node: one line a phase of the week, from the top.
import assert from 'node:assert/strict';
import {homeOrder} from '../src/model/homeOrder.ts';

const QUIET = {
  areResultsWaiting: false,
  isPlayoffBeatTold: false,
  isCrowningWaiting: false,
  isPlateWinnerWaiting: false,
  isRecapWaiting: false,
  isRivalShowWaiting: false,
  isRivalShowUp: false,
  isBettingOpen: true,
  isTurnoverWaiting: false,
  isStretchOn: false,
  isOutOfChips: false,
  playoffs: 'none',
  openBets: 'upcoming',
  hasBetThisWeek: true,
  hasPlace: true,
  hasBoostedGame: true,
  isAlone: false,
  areFewIn: false,
};
const FRESH = {openBets: 'none', hasBetThisWeek: false};
const CLOSED = {isBettingOpen: false, hasBoostedGame: false};

for (const [phase, facts, expected] of [
  ['midweek', {}, 'clock rival openBets today place countedWeek boostedGame feed'],
  ['nothing riding', {openBets: 'none'}, 'clock rival nextBet today place countedWeek boostedGame feed'],
  ['games on', {openBets: 'live'}, 'clock openBets rival today place countedWeek boostedGame feed'],
  [
    'betting just closed',
    {...CLOSED, isTurnoverWaiting: true, isStretchOn: true},
    'clock turnover rival place openBets today countedWeek feed',
  ],
  [
    'the last games',
    {...CLOSED, isStretchOn: true, openBets: 'live'},
    'clock stretch rival place openBets today countedWeek feed',
  ],
  ['Tuesday, results unseen', {...FRESH, areResultsWaiting: true}, 'results clock rival place boostedGame feed'],
  ['Tuesday, results seen', {...FRESH, isRecapWaiting: true}, 'recap clock rival nextBet today place boostedGame feed'],
  [
    'Tuesday, my rival first',
    {...FRESH, isRecapWaiting: true, isRivalShowWaiting: true, isRivalShowUp: true},
    'rival clock nextBet today place boostedGame feed',
  ],
  [
    'Tuesday, my rival told: nothing changes places',
    {...FRESH, isRecapWaiting: true, isRivalShowUp: true},
    'rival recap clock nextBet today place boostedGame feed',
  ],
  ['broke', {openBets: 'none', isOutOfChips: true}, 'clock outOfChips today rival place countedWeek feed'],
  [
    'in the playoffs, games on',
    {playoffs: 'playing', openBets: 'live'},
    'clock match openBets rival today countedWeek boostedGame feed',
  ],
  [
    'for the Plate, nothing riding: no bet is asked for',
    {playoffs: 'forPlate', openBets: 'none'},
    'clock rival today plate countedWeek boostedGame feed',
  ],
  [
    'just knocked out',
    {...FRESH, playoffs: 'untold', isPlayoffBeatTold: true, isRecapWaiting: true},
    'playoffBeat recap clock rival today boostedGame feed',
  ],
  [
    'a season over: one ending at a time',
    {...FRESH, isCrowningWaiting: true, isPlateWinnerWaiting: true, isRecapWaiting: true},
    'crowning clock rival nextBet today place boostedGame feed',
  ],
  [
    'the first week, few in',
    {...FRESH, hasPlace: false, areFewIn: true},
    'clock rival nextBet today boostedGame inviteFriends feed',
  ],
  [
    'alone',
    {...FRESH, hasPlace: false, areFewIn: true, isAlone: true},
    'clock rival nextBet inviteFriends today boostedGame feed',
  ],
])
  assert.equal(homeOrder({...QUIET, ...facts}).join(' '), expected, phase);
console.log('Passed the order of Home');
