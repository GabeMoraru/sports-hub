/* The Plate: what everyone but the two finalists plays for once the playoffs start. The best average weekly record over
   all the playoff weeks wins it, ranked as the season is. A member still in the bracket is not in it until they go out;
   the weeks they played in the bracket then count like anybody's. */
import {pathOf} from './bracket.ts';
import {championOf, rankStandings, REGULAR_WEEKS, weekShare} from './season.ts';
import type {WeekRow} from './table.ts';
import type {PlayoffMatch, Standing, WeekResult} from './types.ts';

export interface PlateRow {
  memberId: string;
  /** null until a playoff week of theirs has counted: nobody wins the Plate without one */
  place: number | null;
  /** after the week before; null: none yet */
  previousPlace: number | null;
  wins: number;
  losses: number;
  ties: number;
  /** the weeks' win shares added up, a missed one at 40% */
  weekShares: number;
  totalProfit: number;
  bestWeek: number | null;
}

/** in the bracket and not beaten yet, the champion included */
const isStillIn = (bracket: readonly PlayoffMatch[], memberId: string) => {
  const last = pathOf(bracket, memberId).at(-1);
  return !!last && (last.winnerId === null || last.winnerId === memberId);
};
const roundsIn = (bracket: readonly PlayoffMatch[]) => Math.max(0, ...bracket.map(({round}) => round));
const isFinalist = (bracket: readonly PlayoffMatch[], memberId: string) =>
  pathOf(bracket, memberId).some(({round}) => round === roundsIn(bracket));

/** may this member play for it now? */
export const isPlateContender = (bracket: readonly PlayoffMatch[], memberId: string) =>
  bracket.length > 0 && !isStillIn(bracket, memberId) && !isFinalist(bracket, memberId);

/** With fewer than two left over once the final is set, there is nobody to beat and no Plate. */
export const hasPlate = (bracket: readonly PlayoffMatch[], members: number) => bracket.length > 0 && members - 2 >= 2;

const compare = (rows: readonly PlateRow[]) => {
  const listed = new Map(rows.map(({memberId}, index) => [memberId, index]));
  return (a: PlateRow, b: PlateRow) =>
    Number(b.bestWeek !== null) - Number(a.bestWeek !== null) ||
    Math.round(b.weekShares * 1e9) - Math.round(a.weekShares * 1e9) ||
    b.totalProfit - a.totalProfit ||
    (b.bestWeek ?? 0) - (a.bestWeek ?? 0) ||
    listed.get(a.memberId)! - listed.get(b.memberId)!;
};
const givePlaces = (rows: PlateRow[]): PlateRow[] =>
  rows.map((row, index) => ({...row, place: row.bestWeek === null ? null : index + 1}));

/**
 * Best first; empty without a Plate. `results`: every result of the season's playoff weeks so far. `standings`: the
 * regular season's, the last thing to break a tie. `before`: this table a week ago.
 */
export function plateStandings(
  memberIds: readonly string[],
  bracket: readonly PlayoffMatch[],
  results: readonly WeekResult[],
  standings: readonly Standing[],
  before: readonly PlateRow[] = [],
): PlateRow[] {
  if (!hasPlate(bracket, memberIds.length)) return [];
  const contenders = memberIds.filter((memberId) => isPlateContender(bracket, memberId));
  // the field of a week is everyone who played it, whoever the ranking is about
  const rows = rankStandings(contenders, results, standings).map((row): PlateRow => {
    const {memberId, wins, losses, ties, weekShares, totalProfit} = row;
    const counted = results.filter((result) => result.memberId === memberId && result.isCounted);
    const bestWeek = counted.length ? Math.max(...counted.map(({profit}) => profit)) : null;
    const previousPlace = before.find((one) => one.memberId === memberId)?.place ?? null;
    return {memberId, place: null, previousPlace, wins, losses, ties, weekShares, totalProfit, bestWeek};
  });
  return givePlaces(rows.sort(compare(rows)));
}

/** null until the final is settled, and in a season without one */
export const plateWinnerOf = (plate: readonly PlateRow[], bracket: readonly PlayoffMatch[]): string | null =>
  championOf(bracket) ? (plate.find(({place}) => place === 1)?.memberId ?? null) : null;

/** The table with this week in it, as it stands, by the rule that will decide it. Only once bankrolls are public. Null
    while any contender's week is not known: a place could be wrong. */
export function plateAsItStands(plate: readonly PlateRow[], rows: readonly WeekRow[]): PlateRow[] | null {
  const field = rows.filter((row) => row.profit !== null && row.canCount).length;
  const next: PlateRow[] = [];
  for (const row of plate) {
    const week = rows.find(({memberId}) => memberId === row.memberId);
    // an account removed since: the next final week drops it
    if (!week) continue;
    if (week.profit === null || !week.record) return null;
    const {profit, record, canCount} = week;
    const settledBets = week.won + week.lost + week.pushed + week.open;
    const share = weekShare({...record, isCounted: canCount, settledBets});
    next.push({
      ...row,
      previousPlace: row.place,
      wins: row.wins + record.wins,
      losses: row.losses + record.losses,
      ties: row.ties + record.ties,
      weekShares: row.weekShares + share,
      totalProfit: row.totalProfit + profit,
      bestWeek: canCount && field ? Math.max(row.bestWeek ?? -Infinity, profit) : row.bestWeek,
    });
  }
  return givePlaces(next.sort(compare(plate)));
}

/** a week id's results that belong to a season's playoffs */
export const isPlayoffWeek = (weekId: string, seasonId: string) =>
  weekId.startsWith(seasonId + '-w') && Number(weekId.slice(weekId.lastIndexOf('-w') + 2)) > REGULAR_WEEKS;
