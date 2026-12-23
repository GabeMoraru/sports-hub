/* Finding a kept recap again. Apart from recap.ts, which works them out on the server: Home loads only this. */
import type {SeasonEnd} from './honours.ts';
import type {WeekRecap} from './recap.ts';

type SeasonsWithWeeks = Record<
  string,
  {weeks: Record<string, {number: number; recap?: WeekRecap}>; end: SeasonEnd | null}
>;
export interface KeptRecap {
  seasonId: string;
  number: number;
  recap: WeekRecap;
}
const seasonNumber = (seasonId: string) => Number(seasonId.replace(/\D/g, '')) || 0;

/** the newest final week a history tells of, if it has a recap. `currentSeasonId` stands after any other. */
export function newestRecap(seasons: SeasonsWithWeeks, currentSeasonId: string): KeptRecap | null {
  const byAge = (seasonId: string) => (seasonId === currentSeasonId ? Infinity : seasonNumber(seasonId));
  const [newest] = Object.entries(seasons)
    .flatMap(([seasonId, {weeks}]) => Object.values(weeks).map((week) => ({seasonId, week})))
    .sort((a, b) =>
      a.seasonId === b.seasonId ? b.week.number - a.week.number : byAge(b.seasonId) - byAge(a.seasonId),
    );
  if (!newest?.week.recap) return null;
  return {seasonId: newest.seasonId, number: newest.week.number, recap: newest.week.recap};
}
