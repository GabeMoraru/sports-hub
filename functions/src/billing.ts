/* The billing kill switch: Google Cloud has no hard spending limit, so a budget's Pub/Sub notification cuts the project
   off its billing account at DISCONNECT_AT_DOLLARS. Everything then stops, free tier excepted, until the owner links
   billing again (BACKEND.md). Google reports costs hours late: spending/usageBreaker.ts, minutes behind, is the one that
   stops a flood, and this one stands behind it with Google's real numbers. */
import {GoogleAuth} from 'google-auth-library';

export const DISCONNECT_AT_DOLLARS = 5;
/** Google repeats the notification a few times an hour, so an old one is a replay and safe to drop */
const OLDEST_NOTIFICATION_MS = 60 * 60_000;

export interface BudgetNotification {
  costAmount?: unknown;
  budgetAmount?: unknown;
  currencyCode?: unknown;
  /** the start of the month the cost is for */
  costIntervalStart?: unknown;
}

const billingMonth = (time: number) =>
  new Date(time).toLocaleDateString('en-US', {timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric'});

/** null: do nothing, with the reason in `why` */
export function reviewBudget(
  notification: BudgetNotification | null,
  publishedAt: number,
  now: number,
  limitDollars: number,
) {
  const {costAmount, budgetAmount, currencyCode, costIntervalStart} = notification ?? {};
  const keep = (why: string) => ({disconnect: false, why});
  if (typeof costAmount !== 'number' || !Number.isFinite(costAmount)) return keep('no cost in the notification');
  if (!(now - publishedAt <= OLDEST_NOTIFICATION_MS)) return keep('an old notification, delivered again');
  const monthStart = typeof costIntervalStart === 'string' ? Date.parse(costIntervalStart) : NaN;
  if (!Number.isFinite(monthStart)) return keep('no billing month in the notification');
  if (billingMonth(monthStart) !== billingMonth(now)) return keep("another month's cost");
  // an account billed in another currency is held to the budget the owner set in it
  const limit = currencyCode === 'USD' ? limitDollars : budgetAmount;
  if (typeof limit !== 'number' || !(limit > 0)) return keep('no limit in the notification');
  if (costAmount < limit) return keep(`${costAmount} is under the limit of ${limit}`);
  return {disconnect: true, why: `${costAmount} has reached the limit of ${limit}`};
}

export interface BillingApi {
  isLinked(): Promise<boolean>;
  unlink(): Promise<void>;
}

export function googleBilling(projectId: string): BillingApi {
  const auth = new GoogleAuth({scopes: ['https://www.googleapis.com/auth/cloud-platform']});
  const url = `https://cloudbilling.googleapis.com/v1/projects/${projectId}/billingInfo`;
  return {
    async isLinked() {
      const {data} = await auth.request<{billingEnabled?: boolean}>({url});
      return data.billingEnabled === true;
    },
    async unlink() {
      await auth.request({url, method: 'PUT', data: {billingAccountName: ''}});
    },
  };
}

export async function cutBilling(why: string, billing: BillingApi): Promise<'alreadyOff' | 'disconnected'> {
  const isLinked = await billing.isLinked().catch((error: unknown) => {
    console.error('Asking whether billing is on failed: cutting it all the same', error);
    return true;
  });
  if (!isLinked) return 'alreadyOff';
  console.error('Disconnecting billing: ' + why);
  await billing.unlink();
  return 'disconnected';
}

export async function handleBudget(
  notification: BudgetNotification | null,
  publishedAt: number,
  now: number,
  billing: BillingApi,
  limitDollars = DISCONNECT_AT_DOLLARS,
): Promise<{outcome: 'kept' | 'alreadyOff' | 'disconnected'; why: string}> {
  const {disconnect, why} = reviewBudget(notification, publishedAt, now, limitDollars);
  if (disconnect) return {outcome: await cutBilling('budget: ' + why, billing), why};
  console.warn('Billing stays on: ' + why);
  return {outcome: 'kept', why};
}
