/* The sample's recaps: weeks 3 to 5 told as the server would tell them (model/recap.ts), from my own bets of history.ts
   and made-up ones of everyone else on the same games. The weeks before have none, like weeks from before recaps were
   kept. */
import {settledWeek} from '../../model/honours.ts';
import {payoutOf} from '../../model/odds.ts';
import {weekRecaps, type WeekRecap} from '../../model/recap.ts';
import {playWeek} from '../../model/season.ts';
import type {Bet, BetLeg, Game, League, Member, SelectionSide, Standing, Team} from '../../model/types.ts';
import {betIdOf, idOf, ME} from './people.ts';
import {seededRandom} from './random.ts';
import {MINUTE} from './world.ts';

/** abbreviation (with its league where two share one), name, color, alternate color */
const TEAMS = Object.fromEntries(
  `LAR Rams #003594 #ffa300, SF 49ers #aa0000 #b3995d, DEN Nuggets #0e2240 #fec524, OKC Thunder #007ac1 #ef3b24,
  MIN Vikings #4f2683 #ffc62f, GB Packers #203731 #ffb612, UK Wildcats #0033a0 #ffffff, DUKE Devils #00539b #ffffff,
  MIA Dolphins #008e97 #fc4c02, BUF Bills #00338d #c60c30, LV Raiders #101820 #a5acaf, KC Chiefs #e31837 #ffb81c,
  CIN Bengals #fb4f14 #101820, PIT Steelers #ffb612 #101820, ATL Hawks #e03a3e #c1d32f, SAC Kings #5a2d81 #63727a,
  UGA Bulldogs #ba0c2f #ffffff, TEX Longhorns #bf5700 #ffffff, HOU Texans #03202f #a71930, TEN Titans #4b92db #0c2340,
  PSU Lions #041e42 #ffffff, OSU Buckeyes #bb0000 #666666, IND Pacers #002d62 #fdbb30, MIL Bucks #00471b #eee1c6,
  DAL Cowboys #003594 #869397, WSH Commanders #5a1414 #ffb612, LAC Chargers #0080c6 #ffc20e, NYY Yankees #0c2340 #c4ced3,
  BOS Boston #007a33 #ba9653`
    .split(',')
    .map((row) => {
      const [abbreviation, name, color, alternateColor] = row.trim().split(' ');
      return [abbreviation, {id: abbreviation, abbreviation, name, color, alternateColor, logoUrl: ''} satisfies Team];
    }),
);

/** games I had nothing on: league, away, home, the home side's spread, and the score */
const MORE_GAMES: Record<number, [League, string, string, number, [away: number, home: number]][]> = {
  5: [['nfl', 'LV', 'KC', -3, [24, 20]]],
  4: [['nfl', 'LAC', 'PIT', -2.5, [17, 27]]],
  3: [['nfl', 'SF', 'GB', 1.5, [30, 13]]],
};
/** who was on the Chiefs in week 5 */
const CHIEFS_BACKERS = 'ParlayPenguin,moose,SnackSpread,zed,PushPrincess,BadBeatBarry,NanaTakesUnder'
  .split(',')
  .map(idOf);
/** a week that everyone but these made count */
const SAT_OUT: Record<number, string[]> = {5: [idOf('over_enjoyer')], 4: [], 3: []};

/** a score this leg could have been graded on: won by a few, lost by next to nothing */
function scoreFor({side, line, marketKind, result, league}: BetLeg, turn: number): [away: number, home: number] {
  const base = {nba: 104, ncaab: 71, mlb: 3, nfl: 20, ncaaf: 24}[league];
  const past = (line !== null && !Number.isInteger(line) ? 0.5 : 1) + (result === 'won' ? [2, 5, 9][turn % 3] : 0);
  const margin = result === 'won' ? past : -past;
  if (marketKind === 'total') {
    const total = (line ?? 0) + (side === 'over' ? margin : -margin);
    const home = Math.floor(total / 2) + 1;
    return [total - home, home];
  }
  const lead = margin - (line ?? 0);
  const homeLead = side === 'home' ? lead : -lead;
  return homeLead > 0 ? [base, base + homeLead] : [base - homeLead, base];
}

const teamAt = (gameLabel: string, end: 'away' | 'home') => TEAMS[gameLabel.split(' @ ')[end === 'away' ? 0 : 1]];
const finalGame = (leg: Pick<BetLeg, 'gameId' | 'league' | 'gameLabel'>, [awayScore, homeScore]: [number, number]) =>
  ({
    ...{id: leg.gameId, league: leg.league, startsAt: 0, state: 'final', clockLabel: 'Final'},
    ...{away: teamAt(leg.gameLabel, 'away'), home: teamAt(leg.gameLabel, 'home'), awayScore, homeScore},
  }) satisfies Game;

/** the other side of a pick */
function across(leg: BetLeg): BetLeg {
  const other = ({home: 'away', away: 'home', over: 'under', under: 'over'} as Record<SelectionSide, SelectionSide>)[
    leg.side
  ];
  const result = leg.result === 'won' ? 'lost' : 'won';
  if (leg.marketKind === 'total')
    return {...leg, side: other, result, label: `${other === 'over' ? 'Over' : 'Under'} ${leg.line}`};
  const {name} = teamAt(leg.gameLabel, other as 'away' | 'home');
  const line = leg.line === null ? null : -leg.line;
  return {
    ...{...leg, side: other, result, line},
    ...{label: line === null ? `${name} to win` : `${name} ${line > 0 ? '+' : ''}${line}`},
    price: leg.marketKind === 'moneyline' ? (leg.price > 0 ? -leg.price - 25 : 120) : leg.price,
  };
}

/** picked for a week that is close at the top, which ParlayPenguin wins, as the feed says */
const SEEDS: Record<number, number> = {3: 43, 4: 44, 5: 1428};

/** the place I had in the season after each week, from the third on; the last one is the standings' own */
const MY_PLACES: Record<number, [rank: number, previousRank: number]> = {3: [7, 8], 4: [6, 7]};

/** my recap of an earlier week; undefined for the ones from before they were kept */
export function myRecap(
  number: number,
  members: readonly Member[],
  earlier: readonly Bet[],
  standings: readonly Standing[],
): WeekRecap | undefined {
  if (!SEEDS[number]) return undefined;
  const weekId = 'sample-w' + number;
  const random = seededRandom(SEEDS[number]);
  const mine = earlier.filter((bet) => bet.weekId === weekId);
  const legs = mine.flatMap((bet) => bet.legs);
  const games: Game[] = legs.map((leg, turn) => finalGame(leg, scoreFor(leg, turn)));
  const extra = MORE_GAMES[number].map(([league, away, home, spread, score], turn): BetLeg => {
    const gameId = `more-${number}-${turn}`;
    const [awayScore, homeScore] = score;
    const market = {marketId: gameId + ':spread', marketKind: 'spread', phase: 'pregame', prop: null} as const;
    const leg = {...{gameId, league, gameLabel: `${away} @ ${home}`, gameStartsAt: 0}, ...market, price: -110} as const;
    games.push(finalGame(leg, score));
    const result = homeScore + spread > awayScore ? 'won' : 'lost';
    return {...leg, side: 'home', line: spread, label: `${TEAMS[home].name} ${spread}`, result};
  });
  // one of my losers was mine alone, so that the week's story is another one
  const pool = [...legs.slice(number === 5 ? 1 : 0), ...legs.map(across), ...extra.map(across)];
  const shuffled = () =>
    pool
      .map((leg) => ({leg, at: random()}))
      .sort((a, b) => a.at - b.at)
      .map(({leg}) => leg);

  const others = members.flatMap(({id: memberId}, index): Bet[] => {
    if (memberId === ME || SAT_OUT[number].includes(memberId)) return [];
    const backsExtra = number === 5 ? CHIEFS_BACKERS.includes(memberId) : index % 3 === 0;
    const picks = [...(backsExtra ? extra : []), ...shuffled().slice(0, 5)];
    return picks.map((leg, turn): Bet => {
      const stake = random.whole(6, 10) * 25;
      const at = turn * MINUTE;
      return {
        ...{id: betIdOf(memberId, `${weekId}-${turn}`), memberId, weekId, legs: [leg], stake},
        ...{payout: payoutOf(stake, [leg.price]), boostPercent: 0, isAllIn: false, isPractice: false},
        ...{status: leg.result === 'won' ? 'won' : 'lost', offeredPrice: null, offer: null, isShared: false},
        ...{tailedBetId: null, fadedBetId: null, placedAt: at, acceptedAt: at, settledAt: at},
      };
    });
  });
  const bets = [...mine, ...others];
  const results = playWeek(
    weekId,
    members.map(({id}) =>
      settledWeek(
        id,
        weekId,
        bets.filter(({memberId}) => memberId === id),
      ),
    ),
  );
  const places = standings.map((one) => {
    const [rank, previousRank] = (one.memberId === ME && MY_PLACES[number]) || [one.rank, one.previousRank];
    return {...one, rank, previousRank, isInPlayoffPosition: rank <= 4};
  });
  const tiers = members.map(
    ({id, tier}) => ({id, from: tier, to: id === ME && number === 5 ? 'platinum' : tier}) as const,
  );
  return weekRecaps({
    bettingClosesAt: Infinity,
    ...{bets, results, games, tiers, standings: places, bracket: [], playoffRound: null, isSeasonOver: false},
  }).get(ME);
}
