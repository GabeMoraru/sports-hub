/* The sample's Plate: a playoff season I am not in the bracket of, leading, behind, won and lost. Shapes for state.ts. */
import {plateStandings, type PlateRow} from '../../model/plate.ts';
import {playRound, playWeek} from '../../model/season.ts';
import type {PlayoffMatch, WeekResult} from '../../model/types.ts';
import {countingChipsOf, WEEKLY_BANKROLL} from '../../model/limits.ts';
import {idOf, ME} from './people.ts';
import type {SampleState} from './state.ts';

/** whose name is on the nameplate this season */
export const PLATE_HOLDER = idOf('SnackSpread');
/** where I end the regular season when the bracket goes on without me */
const MY_RANK = 11;
/** my weeks of the playoffs, by how it goes for me */
const MY_WEEKS = {leading: [505, 390, 720], behind: [-180, 60, -260]};
export type MyPlate = keyof typeof MY_WEEKS;

/** I change places with whoever finished there */
export function finishOutside(state: SampleState) {
  const [mine, theirs] = [state.standings.findIndex(({memberId}) => memberId === ME), MY_RANK - 1];
  const other = state.standings[theirs].memberId;
  state.standings = state.standings.map((row, index) =>
    index === mine ? {...row, memberId: other} : index === theirs ? {...row, memberId: ME} : row,
  );
}

/** a week of the playoffs with everyone in it. `profits`: the seeds', best seed first; the rest have weeks of their own */
export function playoffWeek(state: SampleState, round: number, profits: readonly number[], myPlate?: MyPlate) {
  const profitAt = (memberId: string, index: number) => {
    if (memberId === ME && myPlate) return MY_WEEKS[myPlate][round - 1];
    return profits[index] ?? ((index * 137 + round * 211) % 23) * 40 - 430;
  };
  return playWeek(
    `sample-w${7 + round}`,
    // one of them has stopped playing
    state.standings.map(({memberId}, index) => {
      const settledBets = index === 18 ? 0 : 6;
      return {
        memberId,
        profit: settledBets && profitAt(memberId, index),
        settledBets,
        countingChips: settledBets * 150,
      };
    }),
  );
}

/** the bracket and the Plate after some weeks of the playoffs */
export function playThrough(state: SampleState, bracket: PlayoffMatch[], weeks: readonly WeekResult[][]) {
  const seeds = state.standings.filter((row) => row.isInPlayoffPosition).map(({memberId}) => memberId);
  const memberIds = state.standings.map(({memberId}) => memberId);
  let plate: PlateRow[] = plateStandings(memberIds, bracket, [], state.standings);
  weeks.forEach((week, index) => {
    bracket = playRound(bracket, seeds, index + 1, week);
    plate = plateStandings(memberIds, bracket, weeks.slice(0, index + 1).flat(), state.standings, plate);
  });
  return {bracket, plate};
}

/** the last week, from the bets everyone made in it */
export function lastWeek(state: SampleState, profitOf: (memberId: string) => number, myPlate?: MyPlate): WeekResult[] {
  const bets = [...state.myBets, ...state.otherBets];
  return playWeek(
    'sample-w10',
    state.standings.map(({memberId}) => {
      const own = bets.filter((bet) => bet.memberId === memberId);
      const countingChips = countingChipsOf(own);
      const summary = {
        memberId,
        profit: Math.max(-WEEKLY_BANKROLL, profitOf(memberId)),
        settledBets: own.length,
        countingChips,
      };
      if (memberId !== ME || !myPlate) return summary;
      return {...summary, profit: MY_WEEKS[myPlate][2], settledBets: Math.max(6, own.length), countingChips: 900};
    }),
  );
}
