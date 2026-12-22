/* Monday night: betting has closed, two games are on, and most people still have chips on them. The scores are written down
   (`world.script`), so the night is the same every time: the lead changes hands until the last drive. A shape for state.ts. */
import type {Bet, Game, SelectionSide} from '../../model/types.ts';
import {chipsAfter, sampleBet} from './bets.ts';
import type {Picks} from './bets.ts';
import {ME} from './people.ts';
import type {SampleState} from './state.ts';
import {MINUTE} from './world.ts';

const HOUR = 60 * MINUTE;

/** the week's other games are over: away and home score */
const FINALS: Record<string, [away: number, home: number]> = {
  'nfl-gb-det': [24, 31],
  'mlb-atl-chc': [5, 4],
  'ncaaf-ore-osu': [24, 31],
  'mlb-tor-sea': [3, 5],
  'nba-mia-mil': [101, 112],
  'nba-den-lal': [118, 120],
};
const LIVE: Record<string, Pick<Game, 'awayScore' | 'homeScore' | 'clockLabel'>> = {
  'nfl-buf-kc': {awayScore: 20, homeScore: 17, clockLabel: 'Q4 5:15'},
  'nba-bos-ny': {awayScore: 101, homeScore: 103, clockLabel: 'Q4 4:30'},
};

/** one bet on each finished game: how to win it, how to lose it, and how long ago it was over */
const SETTLED: [won: [string, SelectionSide], lost: [string, SelectionSide], hoursAgo: number][] = [
  [['mlb-atl-chc:moneyline', 'away'], ['mlb-atl-chc:total', 'under'], 92],
  [['nba-mia-mil:spread', 'home'], ['nba-mia-mil:total', 'over'], 71],
  [['ncaaf-ore-osu:spread', 'home'], ['ncaaf-ore-osu:moneyline', 'away'], 52],
  [['mlb-tor-sea:total', 'over'], ['mlb-tor-sea:spread', 'away'], 48],
  [['nfl-gb-det:spread', 'home'], ['nfl-gb-det:moneyline', 'away'], 29],
  [['nba-den-lal:spread', 'home'], ['nba-den-lal:total', 'under'], 26],
];

const KC: Picks = [['nfl-buf-kc:moneyline', 'home']];
const OVER: Picks = [['nfl-buf-kc:total', 'over']];
const UNDER: Picks = [['nfl-buf-kc:total', 'under']];
const BILLS: Picks = [['nfl-buf-kc:spread', 'away']];
const CHIEFS_COVER: Picks = [['nfl-buf-kc:spread', 'home']];
const KNICKS: Picks = [['nba-bos-ny:moneyline', 'home']];
const CELTICS: Picks = [['nba-bos-ny:spread', 'away']];
const BOTH: Picks = [...KC, ...KNICKS];

/** by standing: which settled bets were won (W) or lost (L), their stake, and what still rides */
const STORIES: [results: string, stake: number, riding: [Picks, number][]][] = [
  ['WWLWLW', 175, [[BILLS, 150]]],
  ['WLWWWL', 200, [[OVER, 175]]],
  ['LWWWLW', 150, [[BOTH, 100]]],
  [
    'WWLWWL',
    150,
    [
      [KC, 150],
      [OVER, 100],
    ],
  ],
  ['LWLWWL', 150, [[UNDER, 125]]],
  ['WLWLWW', 150, [[BILLS, 200]]],
  ['LLWWLW', 175, [[[['nfl-buf-kc:playerProp:micah-stroud:rushingYards:68.5', 'under']], 100]]],
  ['LWLLWL', 200, [[CELTICS, 150]]],
  ['WWWLLW', 125, []],
  ['LLLWLL', 175, [[KNICKS, 150]]],
  ['LLWLLL', 150, [[[...OVER, ...KNICKS], 125]]],
  ['WLLWLL', 125, [[CHIEFS_COVER, 100]]],
];

export function mondayNight(state: SampleState) {
  const {world, now, random} = state;
  for (const game of world.games.values()) {
    const final = FINALS[game.id];
    if (final) {
      const [awayScore, homeScore] = final;
      Object.assign(game, {state: 'final', clockLabel: 'Final', awayScore, homeScore, startsAt: now - 30 * HOUR});
      delete game.situation;
    } else if (LIVE[game.id]) Object.assign(game, LIVE[game.id]);
    // the next week's
    else if (game.state === 'scheduled') game.startsAt += 48 * HOUR;
  }
  world.script = {
    'nfl-buf-kc': [
      {tick: 4, side: 'home', points: 7},
      {tick: 9, side: 'away', points: 3},
      {tick: 14, side: 'away', points: 7},
      {tick: 19, side: 'home', points: 7},
    ],
  };
  state.week = {...state.week, bettingClosesAt: now - 3 * HOUR, finalizesAt: now + 9 * HOUR, status: 'bettingClosed'};

  const bets: Bet[] = [];
  state.members.forEach(({id}, index) => {
    const told = STORIES[index];
    const results = told?.[0] ?? Array.from({length: SETTLED.length}, () => (random.chance(0.48) ? 'W' : 'L')).join('');
    const stake = told?.[1] ?? random.whole(5, 7) * 25;
    const riding =
      told?.[2] ??
      (random.chance(0.7)
        ? [
            [
              random.pick([KC, OVER, UNDER, BILLS, CHIEFS_COVER, KNICKS, CELTICS, BOTH]),
              // never more than is left
              Math.min(random.whole(3, 8) * 25, 1000 - stake * 4),
            ] as [Picks, number],
          ]
        : []);
    SETTLED.forEach(([won, lost, hoursAgo], turn) => {
      const isWon = results[turn] === 'W';
      const options = {placedAgo: (hoursAgo + 5) * HOUR, settledAgo: hoursAgo * HOUR};
      bets.push(
        sampleBet(world, now, id, 'week-' + turn, [isWon ? won : lost], stake, isWon ? 'won' : 'lost', options),
      );
    });
    riding.forEach(([picks, chips], turn) => {
      if (chips >= 25)
        bets.push(sampleBet(world, now, id, 'monday-' + turn, picks, chips, 'open', {placedAgo: 6 * HOUR}));
    });
    state.chips[id] = chipsAfter(bets, id);
  });
  state.myBets = bets.filter((bet) => bet.memberId === ME);
  state.otherBets = bets.filter((bet) => bet.memberId !== ME);
}
