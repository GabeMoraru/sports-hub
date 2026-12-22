/* The fast kill switch. A budget hears of a cost hours late (billing.ts); Google's usage counts are minutes old, so every
   two minutes this estimates the bill from them and cuts the billing itself. It runs beside refreshBoards, whose instance
   no phone can reach, so a flood of calls cannot crowd it out. */
import {cutBilling, type BillingApi} from '../billing.ts';
import {HOUR, MINUTE, SECOND, type Server} from '../server.ts';
import {estimateSpending, startOfBillingMonth, type UsagePoint} from './estimate.ts';
import {noteBillingCut, readSpendingLimit} from './limit.ts';
import type {MonitoringApi} from './monitoring.ts';
import {PRICES, type Price} from './prices.ts';

/** schedules start some seconds early or late: this is every second run */
const BETWEEN_REVIEWS = 1.5 * MINUTE;
const BEFORE_SECOND_LOOK = 15 * SECOND;

export interface UsageBreaker {
  billing: BillingApi;
  monitoring: MonitoringApi;
  reviewedAt: number;
  /** the hours gone by, by price, read again each hour: counts can arrive late */
  hours: Map<string, {until: number; points: UsagePoint[]}>;
}
export const createUsageBreaker = (billing: BillingApi, monitoring: MonitoringApi): UsageBreaker => ({
  billing,
  monitoring,
  reviewedAt: -Infinity,
  hours: new Map(),
});

async function readPrice({monitoring, hours}: UsageBreaker, {name, filter}: Price, now: number) {
  const monthStart = startOfBillingMonth(now);
  const to = Math.floor(now / MINUTE) * MINUTE;
  // hours up to one or two hours ago, minutes since
  const until = Math.max(monthStart, (Math.floor(now / HOUR) - 1) * HOUR);
  let known = hours.get(name);
  if (known?.until !== until) {
    const points = until > monthStart ? await monitoring.read({filter, from: monthStart, to: until, every: HOUR}) : [];
    known = {until, points};
    hours.set(name, known);
  }
  if (to <= until) return known.points;
  return [...known.points, ...(await monitoring.read({filter, from: until, to, every: MINUTE}))];
}

/** A count that cannot be read is left out and said: the others still work. */
async function estimate(breaker: UsageBreaker, now: number, limitDollars: number) {
  const usage = new Map<string, UsagePoint[]>();
  await Promise.all(
    PRICES.map(async (price) => {
      try {
        usage.set(price.name, await readPrice(breaker, price, now));
      } catch (error) {
        console.error(`The count of ${price.name} could not be read`, error);
      }
    }),
  );
  return estimateSpending(usage, now, limitDollars);
}

export async function reviewUsage(
  server: Server,
  breaker: UsageBreaker,
): Promise<'waiting' | 'kept' | 'alreadyOff' | 'disconnected'> {
  const now = server.now();
  if (now - breaker.reviewedAt < BETWEEN_REVIEWS) return 'waiting';
  const isFirstOfHour = Math.floor(now / HOUR) !== Math.floor(breaker.reviewedAt / HOUR);
  breaker.reviewedAt = now;
  const limitDollars = await readSpendingLimit(server);
  const first = await estimate(breaker, now, limitDollars);
  if (isFirstOfHour) console.warn(`Spent this month, estimated: $${first.monthDollars.toFixed(2)}`);
  if (!first.reason) return 'kept';
  console.warn('Looking again before cutting the billing: ' + first.reason);
  await server.sleep(BEFORE_SECOND_LOOK);
  breaker.hours.clear();
  const second = await estimate(breaker, server.now(), limitDollars);
  if (!second.reason) {
    console.warn('Billing stays on: the second look did not agree');
    return 'kept';
  }
  const why = 'usage: ' + second.reason;
  const outcome = await cutBilling(why, breaker.billing);
  if (outcome === 'disconnected') await noteBillingCut(server, why, limitDollars);
  return outcome;
}
