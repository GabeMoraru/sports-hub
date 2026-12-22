/* The sample's bigger moments of a season: betting just closed on a full week, a season decided, a table of four and
   one of fifty. Shapes for state.ts. */
import {weekRecord} from '../../model/honours.ts';
import {WEEKLY_BANKROLL} from '../../model/limits.ts';
import {plateStandings, plateWinnerOf} from '../../model/plate.ts';
import {createBracket, playoffSize} from '../../model/season.ts';
import type {Bet, BetStatus, Member, PlayoffMatch, SelectionSide, Standing} from '../../model/types.ts';
import {chipsAfter, sampleBet} from './bets.ts';
import {newsOf} from './feed.ts';
import {idOf, ME} from './people.ts';
import {finishOutside, lastWeek, playoffWeek, playThrough, type MyPlate} from './plate.ts';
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
    PICKS.slice(0, isShort ? 3 : 6).forEach((pick, turn) => {
      const stake = isBusted ? [250, 250, 250, 150, 50, 50][turn] : random.whole(5, 9) * 25;
      let status: BetStatus = random.chance(0.52) ? 'won' : 'lost';
      if (isBusted) status = 'lost';
      else if (turn === 2 && random.chance(0.6)) status = 'open';
      const bet = sampleBet(world, now, id, 'closed-' + turn, [pick], stake, status, {
        allIn: isBusted && turn === 5,
        placedAgo: (40 - turn) * HOUR,
        settledAgo: (30 - turn) * HOUR,
      });
      bets.push(bet);
    });
    state.chips[id] = chipsAfter(bets, id);
  });
  state.myBets = bets.filter((bet) => bet.memberId === ME);
  state.otherBets = bets.filter((bet) => bet.memberId !== ME);
  // told now that everyone's stakes are out: who went all in, and who is out of chips
  state.feed = [...newsOf(state.otherBets, state.chips, now - HOUR, true), ...state.feed];
}

/** each seed's profit, round by round */
const PROFITS = [
  [410, 265, -40, 320, 15, 85, 190, -120],
  [145, 230, 0, 385, 0, 95, 0, 0],
  [310, 510, 0, 275, 0, 0, 0, 0],
];

/** the playoffs with `rounds` of them played. `myPlate`: without me in the bracket, and how the Plate goes for me */
export function playoffs(state: SampleState, rounds: number, members = 20, myPlate?: MyPlate): PlayoffMatch[] {
  resizeTable(state, members, 7);
  if (myPlate) finishOutside(state);
  const seeds = state.standings.filter((row) => row.isInPlayoffPosition).map((row) => row.memberId);
  state.week = {...state.week, number: 8 + rounds, stage: 'playoffs'};
  const weeks = PROFITS.slice(0, rounds).map((profits, index) =>
    playoffWeek(state, index + 1, profits.slice(0, seeds.length), myPlate),
  );
  const {bracket, plate} = playThrough(state, createBracket('sample', seeds), weeks);
  state.plate = plate;
  return bracket;
}

/** the final is over; the week that held it is the last there is */
export function decideSeason(state: SampleState, championSeed: number, myPlate?: MyPlate) {
  playoffs(state, 2, 20, myPlate);
  const plateBefore = state.plate;
  state.bracket = playoffs(state, 3, 20, myPlate);
  const final = state.bracket.at(-1)!;
  const [higher, lower] = [final.higherSeedId!, final.lowerSeedId!];
  final.winnerId = state.standings[championSeed - 1].memberId === lower ? lower : higher;
  const loser = final.winnerId === lower ? higher : lower;
  closeBetting(state);
  const settle = (bet: Bet): Bet => {
    if (bet.status !== 'open') return bet;
    return {...bet, status: 'lost', legs: bet.legs.map((leg) => ({...leg, result: 'lost'}))};
  };
  let bets = [...state.myBets, ...state.otherBets].map(settle);
  const profitOf = (memberId: string) => chipsAfter(bets, memberId) - WEEKLY_BANKROLL;
  // the champion's week has to be the better one: if it isn't, the two trade theirs
  if (profitOf(final.winnerId) < profitOf(loser))
    bets = bets.map((bet) => {
      if (bet.memberId === loser) return {...bet, memberId: final.winnerId!};
      return bet.memberId === final.winnerId ? {...bet, memberId: loser} : bet;
    });
  state.myBets = bets.filter((bet) => bet.memberId === ME);
  state.otherBets = bets.filter((bet) => bet.memberId !== ME);
  [final.higherSeedProfit, final.lowerSeedProfit] = [profitOf(higher), profitOf(lower)];
  // the last week told by its bets, for the Plate as well
  const ids = state.standings.map(({memberId}) => memberId);
  const weeks = [1, 2].map((round) => playoffWeek(state, round, PROFITS[round - 1], myPlate));
  weeks.push(lastWeek(state, profitOf, myPlate));
  state.plate = plateStandings(ids, state.bracket, weeks.flat(), state.standings, plateBefore);
  state.week = {
    ...state.week,
    number: 10,
    status: 'final',
    bettingClosesAt: state.now - 12 * HOUR,
    finalizesAt: state.now - HOUR,
  };
}

/** the last week in everyone's history, with the winners it keeps; a season that is over is filed under a number */
export function keepFinal(state: SampleState, finalBets: readonly Bet[]) {
  const {bracket} = Object.values(state.finishedSeasons)[0] ?? state;
  const final = bracket.at(-1)!;
  for (const [memberId, history] of Object.entries(state.histories)) {
    const bets = finalBets.filter((bet) => bet.memberId === memberId);
    const profit = memberId === final.higherSeedId ? final.higherSeedProfit : final.lowerSeedProfit;
    const season = history.seasons.sample;
    season.weeks[10] = weekRecord(10, {profit: profit ?? 0, settledBets: bets.length, isCounted: true}, bets);
    if (!(LAST_SEASON in state.finishedSeasons)) continue;
    const rank = state.finishedSeasons[LAST_SEASON].standings.findIndex((row) => row.memberId === memberId) + 1;
    const isInPlayoffs = bracket.some((one) => one.higherSeedId === memberId || one.lowerSeedId === memberId);
    const plateWinnerId = plateWinnerOf(state.finishedSeasons[LAST_SEASON].plate, bracket);
    season.end = {rank, members: state.members.length, isInPlayoffs, championId: final.winnerId, plateWinnerId};
    history.seasons[LAST_SEASON] = season;
    delete history.seasons.sample;
  }
}

const LAST_SEASON = 's3';
/** files the season that has just been decided and opens the first week of the next: nobody has a bet or a result */
export function openNextSeason(state: SampleState) {
  const {now, standings, bracket, plate} = state;
  state.finishedSeasons = {[LAST_SEASON]: {standings, bracket, plate}};
  state.plateHolderId = plateWinnerOf(plate, bracket);
  state.plate = [];
  state.week = {
    ...state.week,
    id: 's4-w1',
    seasonId: 's4',
    number: 1,
    stage: 'regular',
    opensAt: now - HOUR,
    bettingClosesAt: now + 6 * 24 * HOUR,
    finalizesAt: now + 7 * 24 * HOUR,
    status: 'open',
  };
  state.myBets = [];
  state.otherBets = [];
  state.bracket = [];
  state.standings = standings.map((row) => ({
    ...row,
    previousRank: null,
    wins: 0,
    losses: 0,
    ties: 0,
    weekShares: 0,
    totalProfit: 0,
    isInPlayoffPosition: false,
  }));
}
