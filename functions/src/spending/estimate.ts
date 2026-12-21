/* What this month's use has cost so far, worked out from Google's own counts, and whether that is reason to cut the
   billing. Pure: usageBreaker.ts reads the counts and acts. */
import {DAY, HOUR} from '../server.ts';
import {PRICES, type Price} from './prices.ts';

/** more than this in one hour, free allowances taken off, is no group of friends: a busy hour costs under $0.20 */
export const MOST_DOLLARS_AN_HOUR = 1;

/** use counted in the minute or hour that ends at `at` */
export interface UsagePoint {
  at: number;
  amount: number;
}
/** by the name of the price; one that is missing could not be read */
export type Usage = ReadonlyMap<string, readonly UsagePoint[]>;

/** Google's days and months start at midnight in California; an hour's difference in summer does not matter here */
const CALIFORNIA = 8 * HOUR;
const dayOf = (time: number) => Math.floor((time - CALIFORNIA) / DAY);
export function startOfBillingMonth(now: number): number {
  const california = new Date(now - CALIFORNIA);
  return Date.UTC(california.getUTCFullYear(), california.getUTCMonth(), 1) + CALIFORNIA;
}

const total = (points: readonly UsagePoint[]) => points.reduce((sum, {amount}) => sum + amount, 0);
/** without its biggest: a single wrong count can never cut the billing, only use that goes on */
function withoutBiggest(points: readonly UsagePoint[]): UsagePoint[] {
  const biggest = points.reduce<UsagePoint | null>(
    (most, point) => (point.amount > (most?.amount ?? 0) ? point : most),
    null,
  );
  return points.filter((point) => point !== biggest);
}

function dollarsFor({dollarsPerUnit, freePerDay = 0, freePerMonth = 0}: Price, points: readonly UsagePoint[]) {
  const days = Map.groupBy(points, ({at}) => dayOf(at - 1));
  const charged = [...days.values()].reduce((sum, day) => sum + Math.max(0, total(day) - freePerDay), 0);
  return Math.max(0, charged - freePerMonth) * dollarsPerUnit;
}

export interface Estimate {
  monthDollars: number;
  hourDollars: number;
  /** why to cut the billing, or null */
  reason: string | null;
}

export function estimateSpending(usage: Usage, now: number, limitDollars: number): Estimate {
  const monthStart = startOfBillingMonth(now);
  const costs = PRICES.map((price) => {
    const isUsable = ({at, amount}: UsagePoint) =>
      Number.isFinite(amount) && amount > 0 && at > monthStart && at <= now + HOUR;
    const points = withoutBiggest((usage.get(price.name) ?? []).filter(isUsable));
    const isRecent = ({at}: UsagePoint) => at > now - HOUR;
    const month = dollarsFor(price, points);
    return {
      name: price.name,
      month,
      hour:
        month -
        dollarsFor(
          price,
          points.filter((point) => !isRecent(point)),
        ),
      isTooMany: total(points.filter(isRecent)) > (price.mostPerHour ?? Infinity),
    };
  });
  const sum = (of: 'month' | 'hour') => costs.reduce((dollars, cost) => dollars + cost[of], 0);
  const biggest = (of: 'month' | 'hour') =>
    costs
      .filter((cost) => cost[of] >= 0.01)
      .sort((a, b) => b[of] - a[of])
      .map((cost) => `${cost.name} $${cost[of].toFixed(2)}`)
      .join(', ');
  const monthDollars = sum('month');
  const hourDollars = sum('hour');
  const tooMany = costs.find((cost) => cost.isTooMany);
  let reason: string | null = null;
  if (monthDollars >= limitDollars)
    reason = `about $${monthDollars.toFixed(2)} this month, over the limit of $${limitDollars}: ${biggest('month')}`;
  else if (hourDollars >= MOST_DOLLARS_AN_HOUR)
    reason = `about $${hourDollars.toFixed(2)} in the last hour, more than friends could cause: ${biggest('hour')}`;
  else if (tooMany) reason = `more ${tooMany.name} in the last hour than friends could cause`;
  return {monthDollars, hourDollars, reason};
}
