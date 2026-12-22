// The one function phones call: who gets through, and how a flood is held back. No emulator, no Google.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {CallableRequest} from 'firebase-functions/https';
import {allowed, answerCalls, HELD_FOR, holdBackFloods, MOST_REQUESTS_A_MINUTE} from '../src/calls.ts';
import {MINUTE, type Server} from '../src/server.ts';

const answer = answerCalls(() => ({}) as Server, {
  react: allowed(2, 100, async (_server, uid, input) => ({uid, input})),
  shareBet: allowed(2, 100, async () => 'shared'),
});
const ask = (data: unknown, uid: string | null = 'ann') =>
  answer({data, ...(uid && {auth: {uid}})} as unknown as CallableRequest);
const refusedWith = (code: string) => (error: unknown) => (error as {code?: string}).code === code;

test('a call reaches its handler by name', async () => {
  assert.deepEqual(await ask({name: 'react', input: {reaction: 'fire'}}), {uid: 'ann', input: {reaction: 'fire'}});
  assert.equal(await ask({name: 'shareBet'}), 'shared');
});

test('strangers, unknown names and huge requests are refused', async () => {
  await assert.rejects(ask({name: 'react'}, null), refusedWith('unauthenticated'));
  for (const data of [null, 'react', {}, {name: 'constructor'}, {name: '__proto__'}, {name: 7}])
    await assert.rejects(ask(data), refusedWith('invalid-argument'), JSON.stringify(data));
  await assert.rejects(ask({name: 'react', input: 'x'.repeat(10_001)}), refusedWith('invalid-argument'));
});

test('each call has its own allowance for each person', async () => {
  for (let count = 0; count < 2; count++) await ask({name: 'react'}, 'bob');
  await assert.rejects(ask({name: 'react'}, 'bob'), refusedWith('resource-exhausted'));
  assert.equal(await ask({name: 'shareBet'}, 'bob'), 'shared');
});

test('past the limit every request waits, until the next minute', async () => {
  let now = 10 * MINUTE;
  const waits: number[] = [];
  const handle = Object.assign((request: string) => 'answer to ' + request, {settings: {cpu: 1}});
  const held = holdBackFloods(
    handle,
    () => now,
    async (milliseconds) => void waits.push(milliseconds),
  );
  assert.equal(held.settings.cpu, 1);
  for (let count = 0; count < MOST_REQUESTS_A_MINUTE; count++) await held('friend');
  assert.deepEqual(waits, []);
  assert.equal(await held('stranger'), 'answer to stranger');
  assert.deepEqual(waits, [HELD_FOR]);
  now += MINUTE;
  await held('friend');
  assert.equal(waits.length, 1);
});
