/* The sample's bigger moments of a season: betting just closed on a full week, a season decided, a table of four and
   one of fifty. Shapes for state.ts. */
import {createBracket, playoffSize, playRound} from '../../model/season.ts';
import {payoutOf} from '../../model/odds.ts';
import type {Bet, BetStatus, Member, PlayoffMatch, SelectionSide, Standing} from '../../model/types.ts';
import {sampleBet} from './bets.ts';
import {idOf, ME} from './people.ts';
import type {SampleState} from './state.ts';
import {MINUTE} from './world.ts';

const HOUR = 60 * MINUTE;

const MORE_NAMES =
  'PuntReturnPat,LiveLineLou,hook_and_ladder,TeaserTina,GarbageTime,TwoMinuteTed,vig,FourthAndLong,MiddleSeatMo,' +
  'BuzzerBeth,OvertimeOllie,FadeMePlease,RainDelayRay,SafetyDance2,juice_box,GoalLineGus,PickSixPiper,' +
  'WildcardWes,FlagOnThePlay,DoubleDribble,KeyNumber7,BenchMob,NickelBackNia,ExtraInnings,SundayScaries,PumpFake,' +
  'icing_kicker,LongshotLena,SeventhInning,PocketAces,ShotClockShay,RedZoneRemy,CoinTossCal,HailMaryMae,' +
  'QuickKick,BoxScoreBo,FullCourtFay,prop_goblin';

/** the first `count` of the sample's members, and more after them, ranked on a season of `weeks` */
export function resizeTable(state: SampleState, count: number, weeks: number) {
  const more = MORE_NAMES.split(',').map((username, index): Member => ({
    id: idOf(username),
    username,
    photoUrl: '',
    tier: 'bronze',
    joinedAt: state.members[0].joinedAt + index * HOUR,
  }));
  state.members = [...state.members, ...more].slice(0, count);
  const games = (count - 1) * weeks;
  state.standings = state.members.map(({id: memberId}, index): Standing => {
    const wins = Math.round(games * (0.8 - (0.6 * index) / (count - 1)));
    return {
      memberId,
      rank: index + 1,
      previousRank: Math.max(1, Math.min(count, index + 1 + [0, 1, -1, 2, 0, -2, 0][index % 7])),
      wins,
      losses: games - wins,
      ties: 0,
      weekShares: wins / (count - 1),
      totalProfit: Math.round((wins - games / 2) * 31),
      isInPlayoffPosition: index < playoffSize(count),
    };
  });
  state.headToHead = state.headToHead.filter(({opponentId}) => state.members.some(({id}) => id === opponentId));
}

const PICKS: [string, SelectionSide][] = [
  ['nfl-gb-det:spread', 'home'],
  ['mlb-atl-chc:total', 'under'],
  ['nfl-buf-kc:moneyline', 'home'],
  ['nba-mia-mil:spread', 'home'],
  ['ncaaf-ore-osu:spread', 'away'],
  ['nba-den-lal:total', 'over'],
];

/** everyone's bets are in, betting is closed, a few are still riding on the last games. One came up short of a counted
    week and one is busted. */
export function closeBetting(state: SampleState) {
  const {world, now, random} = state;
  state.week = {...state.week, bettingClosesAt: now - HOUR, finalizesAt: now + 9 * HOUR, status: 'bettingClosed'};
  const bets: Bet[] = [];
  state.members.forEach(({id}, index) => {
    const isShort = index === 6;
    const isBusted = index === 9;
    let chips = 1000;
    PICKS.slice(0, isShort ? 3 : 6).forEach((pick, turn) => {
      const stake = isBusted ? [250, 250, 250, 150, 50, 50][turn] : random.whole(5, 9) * 25;
      let status: BetStatus = random.chance(0.52) ? 'won' : 'lost';
      if (isBusted) status = 'lost';
      else if (turn === 2 && random.chance(0.6)) status = 'open';
      const bet = sampleBet(world, now, id, 'closed-' + turn, [pick], stake, status, {
        placedAgo: (40 - turn) * HOUR,
        settledAgo: (30 - turn) * HOUR,
      });
      bets.push(bet);
      chips += (status === 'won' ? payoutOf(stake, [bet.legs[0].price], 0) : 0) - stake;
    });
    state.chips[id] = chips;
  });
  state.myBets = bets.filter((bet) => bet.memberId === ME);
  state.otherBets = bets.filter((bet) => bet.memberId !== ME);
}

/** each seed's profit, round by round */
const PROFITS = [
  [410, 265, -40, 320, 15, 85, 190, -120],
  [145, 230, 0, 385, 0, 95, 0, 0],
  [310, 510, 0, 275, 0, 0, 0, 0],
];

/** the playoffs with `rounds` of them played */
export function playoffs(state: SampleState, rounds: number, members = 20): PlayoffMatch[] {
  resizeTable(state, members, 7);
  const seeds = state.standings.filter((row) => row.isInPlayoffPosition).map((row) => row.memberId);
  state.week = {...state.week, number: 8 + rounds, stage: 'playoffs'};
  let bracket = createBracket('sample', seeds);
  for (let round = 1; round <= rounds; round++) {
    const results = seeds.map((memberId, seed) => ({
      memberId,
      weekId: `sample-w${7 + round}`,
      profit: PROFITS[round - 1][seed],
      settledBets: 6,
      isCounted: true,
      wins: 0,
      losses: 0,
      ties: 0,
    }));
    bracket = playRound(bracket, seeds, round, results);
  }
  return bracket;
}

/** the final is over; the week that held it is the last there is */
export function decideSeason(state: SampleState, championSeed: number) {
  state.bracket = playoffs(state, 3);
  const final = state.bracket.at(-1)!;
  const isUpset = state.standings[championSeed - 1].memberId === final.lowerSeedId;
  final.winnerId = isUpset ? final.lowerSeedId : final.higherSeedId;
  if (isUpset) [final.higherSeedProfit, final.lowerSeedProfit] = [final.lowerSeedProfit, final.higherSeedProfit];
  closeBetting(state);
  const settle = (bet: Bet): Bet => (bet.status === 'open' ? {...bet, status: 'lost'} : bet);
  state.myBets = state.myBets.map(settle);
  state.otherBets = state.otherBets.map(settle);
  state.chips[final.higherSeedId!] = 1000 + final.higherSeedProfit!;
  state.chips[final.lowerSeedId!] = 1000 + final.lowerSeedProfit!;
  state.week = {
    ...state.week,
    number: 10,
    status: 'final',
    bettingClosesAt: state.now - 12 * HOUR,
    finalizesAt: state.now - HOUR,
  };
}
