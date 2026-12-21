// The fast kill switch: what the estimate comes to, what makes it cut the billing, and everything that must not. The
// Monitoring and Billing APIs are made up; the limit is read from the Firestore emulator.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {HOUR, MINUTE, serverNote} from '../src/server.ts';
import {estimateSpending, startOfBillingMonth, type UsagePoint} from '../src/spending/estimate.ts';
import type {MonitoringApi} from '../src/spending/monitoring.ts';
import {PRICES} from '../src/spending/prices.ts';
import {createUsageBreaker, reviewUsage} from '../src/spending/usageBreaker.ts';
import {passTime, server as hub, setClock} from './support/hub.ts';

const NOW = Date.parse('2026-12-21T20:00:00Z');
const GB = 1e9;
/** the same amount in each of the last `minutes` minutes */
const steady = (amount: number, minutes: number, end = NOW): UsagePoint[] =>
  Array.from({length: minutes}, (_, index) => ({at: end - index * MINUTE, amount}));
const estimate = (usage: Record<string, UsagePoint[]>, now = NOW, limit = 5) =>
  estimateSpending(new Map(Object.entries(usage)), now, limit);

test('an ordinary month, a big Sunday included, is nowhere near', () => {
  const days = Array.from({length: 20}, (_, day) => NOW - (day + 1) * 24 * HOUR);
  const daily = (amount: number) => days.map((at) => ({at, amount}));
  const {reason, monthDollars, hourDollars} = estimate({
    'function calls': [...daily(4700), ...steady(20, 60)],
    'function CPU': [...daily(4500), ...steady(15, 60)],
    'function memory': [...daily(6300), ...steady(20, 60)],
    logs: [...daily(20e6), ...steady(100_000, 60)],
    // a hundred phones fetching a new version within the hour
    'Hosting downloads': [...daily(0.1 * GB), ...steady((0.5 * GB) / 60, 60)],
    'Realtime Database downloads': [...daily(0.05 * GB), ...steady((0.05 * GB) / 60, 60)],
    'Firestore reads': [...daily(150_000), ...steady(1000, 60)],
    'Firestore writes': [...daily(5000), ...steady(50, 60)],
  });
  assert.equal(reason, null);
  assert.ok(monthDollars < 1 && hourDollars < 0.2, `${monthDollars}, ${hourDollars}`);
});

test('free allowances come off by the day or by the month', () => {
  const days = [1, 2, 3].map((day) => ({at: NOW - day * 24 * HOUR, amount: 1.36 * GB}));
  // the biggest count is always left out, so two days are charged, for 1 GB each
  assert.equal(estimate({'Hosting downloads': days}).monthDollars.toFixed(2), '0.30');
  const calls = [1, 2, 3].map((day) => ({at: NOW - day * 24 * HOUR, amount: 2e6}));
  assert.equal(estimate({'function calls': calls}).monthDollars.toFixed(2), '0.80');
});

test('cuts at the limit, and says what the money went on', () => {
  const slow = Array.from({length: 101}, (_, index) => ({at: NOW - (index + 2) * HOUR, amount: 1e9}));
  const {reason, hourDollars} = estimate({
    logs: slow.map(({at}) => ({at, amount: 0.62 * 2 ** 30})),
    'Hosting downloads': slow,
  });
  assert.equal(hourDollars, 0);
  assert.match(reason ?? '', /this month, over the limit of \$5: Hosting downloads \$1\d\.\d\d, logs \$6\.00/);
  assert.equal(estimate({'Hosting downloads': slow}, NOW, 50).reason, null);
});

test('cuts within minutes when a flood starts', () => {
  // 1 Gbit a second
  const hosting = (minutes: number) => estimate({'Hosting downloads': steady(7.5 * GB, minutes)}).reason;
  assert.equal(hosting(1), null);
  assert.match(hosting(3) ?? '', /in the last hour.*Hosting downloads/);
  assert.match(estimate({'Realtime Database downloads': steady(7.5 * GB, 2)}).reason ?? '', /over the limit/);
  // big documents cost far more to send than their count shows
  assert.match(estimate({'Firestore reads': steady(200_000, 3)}).reason ?? '', /more Firestore reads/);
});

test('one wrong count cuts nothing, in a minute of now or an hour gone by', () => {
  for (const {name} of PRICES)
    for (const at of [NOW, NOW - 30 * MINUTE, NOW - 5 * 24 * HOUR])
      assert.equal(estimate({[name]: [...steady(1, 60), {at, amount: 1e18}]}).reason, null, name);
});

test("missing, malformed and last month's counts are nothing", () => {
  assert.equal(estimate({}).reason, null);
  const odd = [NaN, Infinity, -1e18].flatMap((amount) => steady(amount, 5));
  assert.deepEqual(estimate({'Hosting downloads': odd}), {monthDollars: 0, hourDollars: 0, reason: null});
  const firstDay = Date.parse('2026-12-01T20:00:00Z');
  const lastMonth = steady(100 * GB, 60, Date.parse('2026-12-01T07:00:00Z'));
  assert.equal(estimate({'Hosting downloads': lastMonth}, firstDay).reason, null);
  assert.equal(startOfBillingMonth(Date.parse('2026-12-01T07:59:00Z')), Date.parse('2026-11-01T08:00:00Z'));
});

/** made-up Google: `use` by metric name, a minute */
function createGoogle(use: Record<string, number>) {
  const google = {
    use,
    queries: 0,
    failing: '',
    /** answers a flood only this many more times */
    looksLeft: Infinity,
    unlinks: 0,
    startedAt: NOW - 10 * MINUTE,
  };
  const monitoring: MonitoringApi = {
    async read({filter, from, to, every}) {
      google.queries++;
      if (google.failing && filter.includes(google.failing)) throw new Error('no answer');
      const amount = Object.entries(google.use).find(([metric]) => filter.includes(metric))?.[1] ?? 0;
      if (!amount || google.looksLeft-- <= 0) return [];
      const points: UsagePoint[] = [];
      for (let at = to; at > from; at -= every)
        if (at > google.startedAt) points.push({at, amount: (amount * every) / MINUTE});
      return points;
    },
  };
  const billing = {
    isLinked: async () => google.unlinks === 0,
    unlink: async () => void google.unlinks++,
  };
  return {google, breaker: createUsageBreaker(billing, monitoring)};
}
const HOSTING = 'firebasehosting';

test('the breaker cuts the billing during a flood, once, and leaves the reason', async () => {
  setClock(NOW);
  const {google, breaker} = createGoogle({[HOSTING]: 7.5 * GB});
  assert.equal(await reviewUsage(hub, breaker), 'disconnected');
  assert.equal(google.unlinks, 1);
  const note = (await serverNote(hub, 'spending').get()).data();
  assert.equal(note?.limitDollars, 5);
  assert.match(note?.why, /Hosting downloads/);
  passTime(2 * MINUTE);
  assert.equal(await reviewUsage(hub, breaker), 'alreadyOff');
  assert.equal(google.unlinks, 1);
});

test('a flood it sees only once cuts nothing', async () => {
  setClock(NOW);
  const {google, breaker} = createGoogle({[HOSTING]: 7.5 * GB});
  google.looksLeft = 1;
  assert.equal(await reviewUsage(hub, breaker), 'kept');
  assert.equal(google.unlinks, 0);
});

test('a count that cannot be read cuts nothing and hides no other', async () => {
  setClock(NOW);
  const {google, breaker} = createGoogle({});
  google.failing = 'googleapis';
  assert.equal(await reviewUsage(hub, breaker), 'kept');
  passTime(2 * MINUTE);
  google.failing = 'run.googleapis';
  google.use = {[HOSTING]: 7.5 * GB};
  assert.equal(await reviewUsage(hub, breaker), 'disconnected');
});

test('the owner raises the limit in the database, and a slip of the finger is no limit', async () => {
  setClock(NOW);
  // $0.90 an hour: only the month can cut it
  const {google, breaker} = createGoogle({[HOSTING]: 0.1 * GB});
  google.startedAt = NOW - 8 * HOUR;
  await serverNote(hub, 'spending').set({limitDollars: 20});
  assert.equal(await reviewUsage(hub, breaker), 'kept');
  await serverNote(hub, 'spending').set({limitDollars: 2000});
  passTime(2 * MINUTE);
  assert.equal(await reviewUsage(hub, breaker), 'disconnected');
});

test('looking costs little: under a quarter of the million free reads a month', async () => {
  setClock(NOW);
  const {google, breaker} = createGoogle({[HOSTING]: 1000});
  for (let minute = 0; minute < 24 * 60; minute++) {
    await reviewUsage(hub, breaker);
    passTime(MINUTE);
  }
  assert.ok(google.queries * 31 < 250_000, String(google.queries * 31));
});
