/* The week: Tuesday 6:00 to Tuesday 6:00 on New York's clock, daylight saving included. */
import type {Game, Week} from './types.ts';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TUESDAY = 2;
const TURNOVER_HOUR = 6;
const newYork = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  weekday: 'short',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

function newYorkClock(at: number) {
  const parts = Object.fromEntries(newYork.formatToParts(at).map(({type, value}) => [type, value]));
  return {
    weekday: DAY_NAMES.indexOf(parts.weekday),
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** the moment New York's clocks show 6:00 on this date (a day past the month's end rolls over) */
function sixInTheMorning(year: number, month: number, day: number): number {
  const asIfUtc = Date.UTC(year, month - 1, day, TURNOVER_HOUR);
  // 6:00 or 7:00 there: past 2:00, when the clocks change, so New York is as far behind UTC as it is at 6:00
  const soonAfter = asIfUtc + 5 * 60 * 60 * 1000;
  const clock = newYorkClock(soonAfter);
  const shown = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second);
  return asIfUtc + (soonAfter - shown);
}

/** one day of games, from 6:00 to 6:00: what tips off after midnight still belongs to the evening before */
export interface SportsDay {
  /** "2026-10-08" */
  id: string;
  startsAt: number;
  endsAt: number;
}
export function sportsDayAt(at: number): SportsDay {
  const clock = newYorkClock(at);
  const day = clock.hour < TURNOVER_HOUR ? clock.day - 1 : clock.day;
  return {
    id: new Date(Date.UTC(clock.year, clock.month - 1, day)).toISOString().slice(0, 10),
    startsAt: sixInTheMorning(clock.year, clock.month, day),
    endsAt: sixInTheMorning(clock.year, clock.month, day + 1),
  };
}

export interface WeekBounds {
  opensAt: number;
  /** Monday 6:00: a game that tips off just after midnight still belongs to Sunday */
  mondayStartsAt: number;
  /** the next Tuesday 6:00, when the following week opens */
  finalizesAt: number;
}

/** the week that holds a moment; Tuesday 6:00 itself belongs to the week it opens */
export function weekBoundsAt(at: number): WeekBounds {
  const clock = newYorkClock(at);
  let daysSinceTuesday = (clock.weekday - TUESDAY + 7) % 7;
  if (daysSinceTuesday === 0 && clock.hour < TURNOVER_HOUR) daysSinceTuesday = 7;
  const tuesday = clock.day - daysSinceTuesday;
  return {
    opensAt: sixInTheMorning(clock.year, clock.month, tuesday),
    mondayStartsAt: sixInTheMorning(clock.year, clock.month, tuesday + 6),
    finalizesAt: sixInTheMorning(clock.year, clock.month, tuesday + 7),
  };
}

/** Monday's first game, or Tuesday 6:00 when Monday has none (or only canceled ones) */
export function bettingClosesAt(bounds: WeekBounds, games: readonly Pick<Game, 'startsAt' | 'state'>[]): number {
  const mondayStarts = games
    .filter(({state}) => state !== 'canceled' && state !== 'postponed')
    .map(({startsAt}) => startsAt)
    .filter((startsAt) => startsAt >= bounds.mondayStartsAt && startsAt < bounds.finalizesAt);
  return Math.min(bounds.finalizesAt, ...mondayStarts);
}

export function createWeek(
  about: Pick<Week, 'seasonId' | 'number' | 'stage' | 'boostedGameId'>,
  at: number,
  games: readonly Pick<Game, 'startsAt' | 'state'>[],
): Week {
  const bounds = weekBoundsAt(at);
  return {
    ...about,
    id: `${about.seasonId}-w${about.number}`,
    opensAt: bounds.opensAt,
    bettingClosesAt: bettingClosesAt(bounds, games),
    finalizesAt: bounds.finalizesAt,
    status: 'open',
  };
}
