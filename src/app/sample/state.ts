/* The whole sample as one plain object, and the named scenarios that reshape it for tests and design. */
import {createBracket, playRound} from '../../model/season.ts';
import type {Bet, FeedItem, HeadToHead, Member, PlayoffMatch, Standing, Week} from '../../model/types.ts';
import type {Session} from '../hubSource.ts';
import {myBets, otherBets, sampleBet, WEEK_ID} from './bets.ts';
import type {Picks} from './bets.ts';
import {feed} from './feed.ts';
import {earlierBets} from './history.ts';
import {headToHead, LONG_NAMES, ME, members, standings} from './people.ts';
import {seededRandom} from './random.ts';
import type {Random} from './random.ts';
import {buildWorld, MINUTE} from './world.ts';
import type {SampleWorld} from './world.ts';

export const SCENARIOS = [
  'midSeason',
  'firstWeek',
  'bustedOut',
  'bigWinWaiting',
  'playoffs',
  'signedOut',
  'choosingUsername',
  'emptyFeed',
  'offline',
  'longNames',
  'marketsSuspended',
] as const;
export type Scenario = (typeof SCENARIOS)[number];

export interface SampleState {
  now: number;
  random: Random;
  world: SampleWorld;
  session: Session;
  members: Member[];
  week: Week;
  /** chips left, by member */
  chips: Record<string, number>;
  myBets: Bet[];
  otherBets: Bet[];
  standings: Standing[];
  bracket: PlayoffMatch[];
  headToHead: HeadToHead[];
  feed: FeedItem[];
}

const DAY = 24 * 60 * MINUTE;

export function buildState(scenario: Scenario, seed: number, now: number): SampleState {
  const random = seededRandom(seed);
  const world = buildWorld(now, random);
  const state: SampleState = {
    now,
    random,
    world,
    session: {state: 'ready', memberId: ME, isOffline: false},
    members: members(now),
    week: {
      id: WEEK_ID,
      seasonId: 'sample',
      number: 6,
      stage: 'regular',
      opensAt: now - 4 * DAY,
      bettingClosesAt: now + 2 * DAY,
      finalizesAt: now + 3 * DAY,
      boostedGameId: 'nfl-dal-phi',
      status: 'open',
    },
    chips: {[ME]: 420},
    myBets: myBets(world, now),
    otherBets: otherBets(world, now),
    standings: standings(),
    bracket: [],
    headToHead: headToHead(),
    feed: feed(now),
  };
  SHAPES[scenario]?.(state);
  // a season that has begun has a past; the first week has none
  if (state.myBets.length) state.myBets.push(...earlierBets(now, 6));
  return state;
}

/** the top eight, the first round played */
function playoffBracket(seeds: Standing[]): PlayoffMatch[] {
  const ids = seeds.slice(0, 8).map((one) => one.memberId);
  const profits = [410, 265, -40, 320, 15, 85, 190, -120];
  const results = ids.map((memberId, index) => ({
    memberId,
    weekId: WEEK_ID,
    profit: profits[index],
    settledBets: 6,
    isCounted: true,
    wins: 0,
    losses: 0,
    ties: 0,
  }));
  return playRound(createBracket('sample', ids), ids, 1, results);
}

const SHAPES: Partial<Record<Scenario, (state: SampleState) => void>> = {
  firstWeek(state) {
    state.week = {...state.week, number: 1};
    state.chips = {[ME]: 1000};
    state.myBets = [];
    state.otherBets = [];
    state.standings = state.standings.map((one, index) => ({
      ...one,
      rank: index + 1,
      previousRank: null,
      wins: 0,
      losses: 0,
      ties: 0,
      totalProfit: 0,
      isInPlayoffPosition: false,
    }));
    state.headToHead = [];
    state.feed = state.feed.filter((item) => item.kind === 'memberJoined');
  },
  bustedOut(state) {
    state.chips = {[ME]: 0};
    state.myBets = state.myBets
      .filter((bet) => bet.status === 'lost' || bet.status === 'push')
      .map((bet) => ({...bet, status: 'lost', stake: 250, legs: bet.legs.map((leg) => ({...leg, result: 'lost'}))}));
  },
  bigWinWaiting(state) {
    const {world, now} = state;
    const settled = (name: string, picks: Picks, stake: number, status: 'won' | 'lost') =>
      sampleBet(world, now, ME, name, picks, stake, status, {placedAgo: 6 * 60 * MINUTE, settledAgo: 4 * MINUTE});
    state.myBets = [
      settled(
        'longshot',
        [
          ['nfl-gb-det:moneyline', 'away'],
          ['mlb-atl-chc:moneyline', 'away'],
        ],
        150,
        'won',
      ),
      settled('small-win', [['nfl-gb-det:spread', 'home']], 40, 'won'),
      settled('miss', [['mlb-atl-chc:total', 'under']], 60, 'lost'),
      ...state.myBets.filter((bet) => bet.status === 'open'),
    ];
    state.chips = {[ME]: 1085};
  },
  playoffs(state) {
    state.week = {...state.week, number: 8, stage: 'playoffs'};
    state.bracket = playoffBracket(state.standings);
  },
  signedOut(state) {
    state.session = {state: 'signedOut', memberId: null, isOffline: false};
  },
  choosingUsername(state) {
    state.members = state.members.filter((one) => one.id !== ME);
    state.session = {...state.session, state: 'choosingUsername'};
  },
  emptyFeed: (state) => void (state.feed = []),
  offline: (state) => void (state.session = {...state.session, isOffline: true}),
  longNames(state) {
    for (const member of state.members) {
      const long = LONG_NAMES[member.id];
      if (!long) continue;
      member.username = long;
    }
    for (const market of state.world.markets.values())
      if (market.prop) market.prop.playerName = market.prop.playerName.replace(' ', ' Alexander-Montgomery ');
  },
  marketsSuspended(state) {
    for (const market of state.world.markets.values())
      if (market.phase === 'live' || market.kind === 'playerProp') market.status = 'suspended';
  },
};
