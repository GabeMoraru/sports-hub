/* Calls per person per minute. Counted in each instance's memory: it costs nothing, and the few instances a function
   may have (index.ts) keep the total small. */
import {Refusal} from './refusal.ts';
import {MINUTE} from './server.ts';

export function createRateLimit(callsPerMinute: number) {
  const calls = new Map<string, number[]>();
  return (uid: string, now: number): void => {
    if (calls.size > 1000) calls.clear();
    const recent = (calls.get(uid) ?? []).filter((at) => at > now - MINUTE);
    if (recent.length >= callsPerMinute) throw new Refusal('tooManyRequests');
    calls.set(uid, [...recent, now]);
  };
}
