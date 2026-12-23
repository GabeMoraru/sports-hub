/* How long until, and how long ago, in the fewest words. */
import {dayKey} from '../../../app/days.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** a number and its unit, as one flap */
export interface ClockPart {
  number: number;
  unit: string;
}
const part = (number: number, unit: string): ClockPart => ({number, unit: number === 1 ? unit : unit + 's'});

/** the two largest units left: 2 days 4 hours, 3 hours 12 mins, 9 mins; nothing once it has passed */
export function timeLeft(until: number, now: number): ClockPart[] {
  // counted to the minute, rounded up, so "1 min" is the last thing it says
  const left = Math.ceil((until - now) / MINUTE) * MINUTE;
  if (left <= 0) return [];
  const [days, hours, minutes] = [Math.floor(left / DAY), Math.floor((left % DAY) / HOUR), (left % HOUR) / MINUTE];
  const parts = days ? [part(days, 'day'), part(hours, 'hour')] : [part(hours, 'hour'), part(minutes, 'min')];
  return parts.filter(({number}) => number > 0);
}

/** "now", "3 min", "4 h", "2 days" */
export function timeAgo(at: number, now: number): string {
  const passed = Math.max(0, now - at);
  if (passed < MINUTE) return 'now';
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min`;
  if (passed < DAY) return `${Math.floor(passed / HOUR)} h`;
  const days = Math.floor(passed / DAY);
  return days === 1 ? '1 day' : `${days} days`;
}

/** "Monday 8:15 PM" */
export const dayAndTime = (at: number) =>
  new Date(at).toLocaleString([], {weekday: 'long', hour: 'numeric', minute: '2-digit'});

/** "8:15 PM" today, "Mon 8:15 PM" on another day */
export const timeOrDay = (at: number, now: number) =>
  new Date(at).toLocaleString([], {
    ...(dayKey(at) === dayKey(now) ? {} : {weekday: 'short'}),
    hour: 'numeric',
    minute: '2-digit',
  });
