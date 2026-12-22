/* The hours nobody is woken, on the device's own clock: 23:00 to 9:00, daylight saving included. */
import {DAY, HOUR, MINUTE} from '../server.ts';

const QUIET_FROM = 23;
const QUIET_UNTIL = 9;
/** a notification sent just before 23:00 would arrive after it */
const TOO_CLOSE = MINUTE;

const clocks = new Map<string, Intl.DateTimeFormat>();
function clockOf(timeZone: string): Intl.DateTimeFormat {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    clocks.set(timeZone, clock);
  }
  return clock;
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[\w+/-]{1,64}$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: value});
    return true;
  } catch {
    return false;
  }
}

/** milliseconds since midnight, as the clock on the wall shows it */
function timeOfDay(at: number, timeZone: string): number {
  const parts = Object.fromEntries(
    clockOf(timeZone)
      .formatToParts(at)
      .map(({type, value}) => [type, Number(value)]),
  );
  return parts.hour * HOUR + parts.minute * MINUTE + parts.second * 1000 + (at % 1000);
}

/** the next moment the clock shows this hour, now included */
function nextTime(at: number, timeZone: string, hour: number): number {
  const wanted = hour * HOUR;
  const next = at + ((wanted - timeOfDay(at, timeZone) + DAY) % DAY);
  // the clocks changed on the way: off by the hour they moved
  const shown = timeOfDay(next, timeZone);
  const off = ((shown - wanted + DAY + DAY / 2) % DAY) - DAY / 2;
  return next - off;
}

export const quietStartsAt = (at: number, timeZone: string) => nextTime(at, timeZone, QUIET_FROM);

/** now when the device may be disturbed, else the 9:00 that ends the quiet */
export function awakeAt(at: number, timeZone: string): number {
  const time = timeOfDay(at, timeZone);
  const isQuiet = time >= QUIET_FROM * HOUR - TOO_CLOSE || time < QUIET_UNTIL * HOUR;
  return isQuiet ? nextTime(at, timeZone, QUIET_UNTIL) : at;
}
