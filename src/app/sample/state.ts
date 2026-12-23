/* The whole sample as one plain object, and the named scenarios that reshape it for tests and design. */
import type {GroupParlay} from '../../model/groupParlay.ts';
import type {MemberHistory} from '../../model/honours.ts';
import type {PlateRow} from '../../model/plate.ts';
import type {Bet, FeedItem, HeadToHead, Member, PlayoffMatch, Standing, Week} from '../../model/types.ts';
import type {Session} from '../hubSource.ts';
import {chipsAfter, myBets, otherBets, sampleBet, WEEK_ID} from './bets.ts';
import type {Picks} from './bets.ts';
import {buildCards, type CardShape, type SampleCards} from './cards.ts';
import {feed} from './feed.ts';
import {groupParlayScenario, someoneElses} from './groupParlays.ts';
import {earlierBets} from './history.ts';
import {memberHistories} from './pastSeasons.ts';
import {headToHead, LONG_NAMES, ME, members, standings} from './people.ts';
import {mondayNight} from './mondayNight.ts';
import {PLATE_HOLDER} from './plate.ts';
import {drawRivals} from './rivals.ts';
import {seededRandom} from './random.ts';
import type {Random} from './random.ts';
import {closeBetting, decideSeason, keepFinal, openNextSeason, playoffs, resizeTable} from './table.ts';
import {followed, turnover, turnoverQuiet} from './turnover.ts';
import {buildWorld, MINUTE} from './world.ts';
import type {SampleWorld} from './world.ts';

export const SCENARIOS = [
  'midSeason',
  'firstWeek',
  'newWeek',
  'bustedOut',
  'bigWinWaiting',
  'playoffs',
  'signedOut',
  'choosingUsername',
  'emptyFeed',
  'offline',
  'longNames',
  'marketsSuspended',
  'bettingClosed',
  'playoffsClosed',
  'championship',
  'championshipLost',
  'seasonOver',
  'seasonOverLost',
  'fourMembers',
  'fiftyMembers',
  'plateStart',
  'plateLeading',
  'plateBehind',
  'plateClosed',
  'plateWon',
  'plateLost',
  'threePlayoffs',
  'mondayNight',
  'mondayNightTwo',
  'mondayNightFifty',
  'mondayNightPlayoffs',
  'groupParlayMine',
  'groupParlayLocked',
  'groupParlayPlaced',
  'groupParlayWon',
  'groupParlayLost',
  'cardFresh',
  'cardClean',
  'noCard',
  'turnover',
  'turnoverQuiet',
  'followedWin',
  'followedLoss',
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
  groupParlays: GroupParlay[];
  standings: Standing[];
  bracket: PlayoffMatch[];
  headToHead: HeadToHead[];
  plate: PlateRow[];
  plateHolderId: string | null;
  feed: FeedItem[];
  cards: SampleCards;
  /** by member */
  histories: Record<string, MemberHistory>;
  /** seasons gone by, by id */
  finishedSeasons: Record<string, {standings: Standing[]; bracket: PlayoffMatch[]; plate: PlateRow[]}>;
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
    chips: {},
    myBets: myBets(world, now),
    otherBets: otherBets(world, now),
    groupParlays: scenario === 'midSeason' || scenario === 'longNames' ? someoneElses(world, now) : [],
    standings: standings(),
    bracket: [],
    headToHead: headToHead(),
    plate: [],
    plateHolderId: PLATE_HOLDER,
    feed: [],
    cards: {cards: [], sides: {}, carried: [], rows: []},
    histories: {},
    finishedSeasons: {},
  };
  const countChips = () => {
    for (const {id} of state.members) state.chips[id] = chipsAfter([...state.myBets, ...state.otherBets], id);
  };
  countChips();
  state.feed = feed(now, state.otherBets, state.chips);
  SHAPES[scenario]?.(state);
  const finalBets = [...state.myBets, ...state.otherBets];
  const isOver = scenario in SEASON_ENDS;
  const standingsThen = state.standings;
  if (isOver) openNextSeason(state);
  countChips();
  state.cards = buildCards(CARD_SHAPES[scenario] ?? 'underWay', state);
  // a season that has begun has a past; the first week has none
  if (state.myBets.length || scenario === 'newWeek' || isOver) {
    const earlier = earlierBets(now, 6);
    state.myBets.push(...earlier);
    state.histories = memberHistories(state.members, earlier, standingsThen);
    if (state.week.status === 'final' || isOver) keepFinal(state, finalBets);
  }
  drawRivals(state);
  return state;
}

/** today's card, where it is not the usual one */
const CARD_SHAPES: Partial<Record<Scenario, CardShape>> = {
  firstWeek: 'fresh',
  newWeek: 'fresh',
  cardFresh: 'fresh',
  cardClean: 'clean',
  noCard: 'none',
};

/** the same two, a day later: the next season has opened, as it does within moments of a final */
const SEASON_ENDS: Partial<Record<Scenario, (state: SampleState) => void>> = {
  seasonOver: (state) => decideSeason(state, 4),
  seasonOverLost: (state) => decideSeason(state, 2),
  plateWon: (state) => decideSeason(state, 2, 'leading'),
  plateLost: (state) => decideSeason(state, 2, 'behind'),
};
const SHAPES: Partial<Record<Scenario, (state: SampleState) => void>> = {
  firstWeek(state) {
    state.week = {...state.week, number: 1};
    state.myBets = [];
    state.otherBets = [];
    state.standings = state.standings.map((one, index) => ({
      ...one,
      rank: index + 1,
      previousRank: null,
      wins: 0,
      losses: 0,
      ties: 0,
      weekShares: 0,
      totalProfit: 0,
      isInPlayoffPosition: false,
    }));
    state.headToHead = [];
    state.feed = state.feed.filter((item) => item.kind === 'memberJoined');
  },
  /** Tuesday morning: week 5 is final, week 6 has just opened and nobody has bet */
  newWeek(state) {
    const HOUR = 60 * MINUTE;
    state.week = {
      ...state.week,
      opensAt: state.now - 3 * HOUR,
      bettingClosesAt: state.now + 6 * DAY,
      finalizesAt: state.now + 7 * DAY - 3 * HOUR,
    };
    state.myBets = [];
    state.otherBets = [];
    const news = state.feed.filter(({kind}) => ['weeklyWinner', 'rankChange', 'memberJoined'].includes(kind));
    state.feed = news.map((item) => (item.kind === 'memberJoined' ? item : {...item, at: state.week.opensAt}));
  },
  bustedOut(state) {
    const {world, now} = state;
    const lost = (name: string, picks: Picks, stake: number, allIn = false) =>
      sampleBet(world, now, ME, name, picks, stake, 'lost', {allIn, placedAgo: 40 * 60 * MINUTE});
    state.myBets = [
      lost('last-stand', [['nfl-gb-det:total', 'under']], 500, true),
      lost('packers', [['nfl-gb-det:spread', 'away']], 250),
      lost('under-cubs', [['mlb-atl-chc:total', 'under']], 250),
    ];
  },
  bigWinWaiting(state) {
    const {world, now} = state;
    const settled = (name: string, picks: Picks, stake: number, status: 'won' | 'lost') =>
      sampleBet(world, now, ME, name, picks, stake, status, {placedAgo: 6 * 60 * MINUTE, settledAgo: 4 * MINUTE});
    state.myBets = [
      settled(
        'longshot',
        [
          ['nfl-gb-det:moneyline', 'home'],
          ['mlb-atl-chc:moneyline', 'away'],
        ],
        250,
        'won',
      ),
      settled('small-win', [['nfl-gb-det:spread', 'home']], 40, 'won'),
      settled('miss', [['mlb-atl-chc:total', 'under']], 60, 'lost'),
      ...state.myBets.filter((bet) => bet.status === 'open'),
    ];
  },
  playoffs: (state) => void (state.bracket = playoffs(state, 1)),
  bettingClosed: closeBetting,
  // the bracket goes on without me
  plateStart: (state) => void (state.bracket = playoffs(state, 0, 20, 'leading')),
  plateLeading: (state) => void (state.bracket = playoffs(state, 2, 20, 'leading')),
  plateBehind: (state) => void (state.bracket = playoffs(state, 1, 20, 'behind')),
  plateClosed(state) {
    state.bracket = playoffs(state, 2, 20, 'leading');
    closeBetting(state);
  },
  /** two for the final and nobody left over but one: no Plate */
  threePlayoffs(state) {
    const me = state.members.find(({id}) => id === ME)!;
    const others = state.members.filter((one) => one !== me);
    state.members = [...others.slice(0, 2), me];
    state.bracket = playoffs(state, 0, 3);
    state.feed = state.feed.filter(({memberId}) => state.members.some(({id}) => id === memberId));
  },
  playoffsClosed(state) {
    state.bracket = playoffs(state, 1);
    closeBetting(state);
  },
  championship: (state) => decideSeason(state, 4),
  championshipLost: (state) => decideSeason(state, 2),
  ...SEASON_ENDS,
  fourMembers: (state) => resizeTable(state, 4, 5),
  fiftyMembers(state) {
    resizeTable(state, 50, 5);
    closeBetting(state);
  },
  mondayNight,
  mondayNightTwo(state) {
    const me = state.members.find((one) => one.id === ME)!;
    state.members = [me, ...state.members.filter((one) => one !== me)];
    resizeTable(state, 2, 5);
    mondayNight(state);
  },
  mondayNightFifty(state) {
    resizeTable(state, 50, 5);
    mondayNight(state);
  },
  mondayNightPlayoffs(state) {
    state.bracket = playoffs(state, 1);
    mondayNight(state);
  },
  groupParlayMine: (state) => groupParlayScenario(state, 'mine'),
  groupParlayLocked: (state) => groupParlayScenario(state, 'locked'),
  groupParlayPlaced: (state) => groupParlayScenario(state, 'placed'),
  groupParlayWon: (state) => groupParlayScenario(state, 'won'),
  groupParlayLost: (state) => groupParlayScenario(state, 'lost'),
  turnover,
  turnoverQuiet,
  followedWin: (state) => followed(state, 'won'),
  followedLoss: (state) => followed(state, 'lost'),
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
