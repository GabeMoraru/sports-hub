// The billing kill switch: what makes it act, and everything that must not. No emulator, no Google.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {handleBudget, type BudgetNotification} from '../src/billing.ts';

const NOW = Date.parse('2026-12-21T20:00:00Z');
const over: BudgetNotification = {
  costAmount: 5.01,
  budgetAmount: 5,
  currencyCode: 'USD',
  costIntervalStart: '2026-12-01T08:00:00Z',
};
async function run(
  notification: BudgetNotification | null,
  {publishedAt = NOW, isLinked = true, now = NOW, limitDollars = 5} = {},
) {
  let unlinks = 0;
  const billing = {
    isLinked: async () => isLinked,
    unlink: async () => {
      unlinks++;
    },
  };
  const {outcome} = await handleBudget(notification, publishedAt, now, billing, limitDollars);
  assert.equal(unlinks, outcome === 'disconnected' ? 1 : 0);
  return outcome;
}

test('disconnects at five dollars, once', async () => {
  assert.equal(await run(over), 'disconnected');
  assert.equal(await run({...over, costAmount: 5}), 'disconnected');
  assert.equal(await run(over, {isLinked: false}), 'alreadyOff');
});

test('a budget set too high still disconnects at five dollars, one set too low does not', async () => {
  assert.equal(await run({...over, costAmount: 6, budgetAmount: 500}), 'disconnected');
  assert.equal(await run({...over, costAmount: 0.02, budgetAmount: 0.01}), 'kept');
});

test('the owner can raise the limit', async () => {
  assert.equal(await run({...over, costAmount: 9}, {limitDollars: 10}), 'kept');
  assert.equal(await run({...over, costAmount: 10}, {limitDollars: 10}), 'disconnected');
});

test('tiny, missing and nonsense amounts change nothing', async () => {
  for (const costAmount of [0, 0.01, 4.99, -5, NaN, Infinity, '9', null, undefined])
    assert.equal(await run({...over, costAmount}), 'kept', String(costAmount));
  assert.equal(await run(null), 'kept');
  assert.equal(await run({...over, costIntervalStart: undefined}), 'kept');
});

test('replays change nothing: an old delivery, or last month', async () => {
  assert.equal(await run(over, {publishedAt: NOW - 2 * 3_600_000}), 'kept');
  assert.equal(await run({...over, costIntervalStart: '2026-11-01T07:00:00Z'}), 'kept');
  assert.equal(
    await run(over, {now: Date.parse('2027-01-01T12:00:00Z'), publishedAt: Date.parse('2027-01-01T12:00:00Z')}),
    'kept',
  );
});

test('another currency is held to its own budget', async () => {
  assert.equal(await run({...over, currencyCode: 'ILS', costAmount: 6, budgetAmount: 18}), 'kept');
  assert.equal(await run({...over, currencyCode: 'ILS', costAmount: 18, budgetAmount: 18}), 'disconnected');
  assert.equal(await run({...over, currencyCode: 'ILS', costAmount: 18, budgetAmount: undefined}), 'kept');
});

test('not knowing whether billing is on is no reason to leave it on', async () => {
  let unlinks = 0;
  const billing = {
    isLinked: async () => {
      throw new Error('permission denied');
    },
    unlink: async () => void unlinks++,
  };
  assert.equal((await handleBudget(over, NOW, NOW, billing)).outcome, 'disconnected');
  assert.equal(unlinks, 1);
});
