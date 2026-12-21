/* Calls per person per minute and per day. Counted in each instance's memory: it costs nothing, and a function has one
   instance (placeBet two, index.ts). An instance that is replaced starts counting again. */
import {Refusal} from './refusal.ts';
import {DAY, MINUTE} from './server.ts';

/** people remembered at once: far more than there can be members */
const MOST_PEOPLE = 5000;
interface Calls {
  dayStartedAt: number;
  today: number;
  recent: number[];
}

export function createRateLimit({perMinute, perDay}: {perMinute: number; perDay: number}) {
  const calls = new Map<string, Calls>();
  return (uid: string, now: number): void => {
    const known = calls.get(uid);
    const own = known && now - known.dayStartedAt < DAY ? known : {dayStartedAt: now, today: 0, recent: []};
    const recent = own.recent.filter((at) => at > now - MINUTE);
    if (recent.length >= perMinute || own.today >= perDay) throw new Refusal('tooManyRequests');
    // whoever has been away longest is forgotten first
    calls.delete(uid);
    if (calls.size >= MOST_PEOPLE) calls.delete(calls.keys().next().value as string);
    calls.set(uid, {...own, today: own.today + 1, recent: [...recent, now]});
  };
}
