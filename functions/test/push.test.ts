// Notifications from end to end: a bet, a week or a playoff round makes them, and a made-up push service opens them.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ALL_PUSH_KINDS, type PushDevice} from '../../src/model/push.ts';
import type {Game, SelectionSide} from '../../src/model/types.ts';
import {placeBet} from '../src/bets/placeBet.ts';
import {findOverdueGames, settleDueGames} from '../src/bets/settle.ts';
import {pollLive} from '../src/live/poll.ts';
import {removeAccount} from '../src/members/removeAccount.ts';
import {createProfile} from '../src/members/profile.ts';
import {devicesOf, removePushDevice, savePushDevice, sendTestPush} from '../src/push/devices.ts';
import type {PushQueue} from '../src/push/plan.ts';
import {sendWaiting} from '../src/push/queue.ts';
import {DAY, HOUR, MINUTE, SECOND, type Server, type StoredWeek} from '../src/server.ts';
import {createWeekMemory, runWeeks} from '../src/weeks/runWeeks.ts';
import {
  addGame,
  addMember,
  addWeek,
  codeOf,
  feeds,
  MONDAY_NIGHT,
  NEXT_TUESDAY,
  passTime,
  read,
  server,
  setClock,
  setSpread,
  slip,
  storedBet,
  THURSDAY,
} from './support/hub.ts';
import {createPushService} from './support/pushService.ts';

const TUESDAY_NINE = NEXT_TUESDAY + 3 * HOUR;

/** a server that sends, and members with one phone each */
async function setUp(...memberIds: string[]) {
  const service = createPushService();
  const hub = service.connect(server);
  for (const id of memberIds) {
    await addMember(id);
    await savePushDevice(hub, id, service.device(id));
  }
  return {service, hub};
}
const deviceIds = async (memberId: string) => (await devicesOf(server, memberId).get()).docs.map(({id}) => id).sort();
const queue = (memberId: string) => read<PushQueue>('pushQueue/' + memberId);

async function bet(hub: Server, memberId: string, gameId: string, side: SelectionSide = 'home', line = -3.5) {
  return placeBet(hub, memberId, slip(gameId, {}, {side, seenLine: side === 'home' ? line : -line}));
}
/** the games end 110 to 100, and are graded */
async function finish(hub: Server, ...gameIds: string[]) {
  for (const id of gameIds) {
    await addGame(id, {...(feeds.games.get(id) as Game), state: 'final', homeScore: 110, awayScore: 100});
    const {league, startsAt} = feeds.games.get(id) as Game;
    await server.firestore.doc('settlements/' + id).set({gameId: id, league, startsAt, dueAt: server.now(), checks: 0});
  }
  await settleDueGames(hub);
}

// ---- devices

test('a device is saved, renewed without a write, changed and removed', async () => {
  const {service, hub} = await setUp('ann');
  const phone = service.device('one');
  assert.deepEqual(await savePushDevice(hub, 'ann', phone), {});
  const stored = async () => (await devicesOf(server, 'ann').doc('device-one').get()).updateTime?.toMillis();
  const savedAt = await stored();
  passTime(HOUR);
  await savePushDevice(hub, 'ann', phone);
  assert.equal(await stored(), savedAt, 'the same device at the next launch writes nothing');
  await savePushDevice(hub, 'ann', {...phone, timeZone: 'Europe/Berlin'});
  assert.notEqual(await stored(), savedAt);
  await removePushDevice(hub, 'ann', {deviceId: 'device-one'});
  assert.deepEqual(await deviceIds('ann'), ['device-ann']);
  assert.equal(await codeOf(savePushDevice(hub, 'stranger', phone)), 'notAMember');
  assert.equal(await codeOf(savePushDevice(server, 'ann', phone)), 'failed-precondition', 'no key, no notifications');
});

test('nothing but a real device gets in', async () => {
  const {service, hub} = await setUp('ann');
  const good = service.device('good');
  const bad: Record<string, unknown>[] = [
    {deviceId: undefined},
    {deviceId: '../../x/y/z'},
    {deviceId: 'short'},
    {deviceId: 'x'.repeat(65)},
    {endpoint: 'https://evil.example/push'},
    {endpoint: 'http://web.push.apple.com/x'},
    {endpoint: undefined},
    {keys: undefined},
    {keys: {...good.keys, p256dh: 'x'}},
    // the right length, and not a point on the curve
    {keys: {...good.keys, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url')}},
    {keys: {...good.keys, auth: 'x'}},
    {choices: undefined},
    {choices: {results: true}},
    {choices: {...ALL_PUSH_KINDS, results: 'yes'}},
    {timeZone: 'Mars/Base'},
    {timeZone: undefined},
  ];
  for (const change of bad)
    assert.equal(
      await codeOf(savePushDevice(hub, 'ann', {...good, ...change})),
      'invalid-argument',
      JSON.stringify(change),
    );
  for (const input of [null, 'x', 7, []])
    assert.equal(await codeOf(savePushDevice(hub, 'ann', input)), 'invalid-argument');
  await savePushDevice(hub, 'ann', {...good, extra: 'x'});
  assert.ok(!('extra' in ((await devicesOf(server, 'ann').doc('device-good').get()).data() ?? {})));
});

test('five devices a member: the one longest away goes', async () => {
  const {service, hub} = await setUp('ann');
  for (const name of ['two22', 'three', 'four4', 'five5', 'six66']) {
    passTime(MINUTE);
    await savePushDevice(hub, 'ann', service.device(name));
  }
  assert.deepEqual(await deviceIds('ann'), [
    'device-five5',
    'device-four4',
    'device-six66',
    'device-three',
    'device-two22',
  ]);
});

test('a phone that signs in as someone else leaves the first', async () => {
  const {service, hub} = await setUp('ann', 'ben');
  const shared = service.device('shared');
  await savePushDevice(hub, 'ann', shared);
  await savePushDevice(hub, 'ben', shared);
  assert.deepEqual([await deviceIds('ann'), await deviceIds('ben')], [['device-ann'], ['device-ben', 'device-shared']]);
  await savePushDevice(hub, 'ben', {...shared, deviceId: 'device-renamed'});
  assert.deepEqual(await deviceIds('ben'), ['device-ben', 'device-renamed'], 'nor is it told twice under two ids');
});

test('removing an account takes its devices and all that waits for them', async () => {
  const service = createPushService();
  const hub = service.connect(server);
  await addWeek();
  for (const [uid, name] of [
    ['u1', 'Casey'],
    ['u2', 'Robin'],
  ]) {
    await createProfile(hub, {uid, googleId: 'g' + uid}, {username: name}, 10);
    await savePushDevice(hub, uid, service.device(uid));
    await server.firestore.doc('pushQueue/' + uid).set({memberId: uid, lookAt: 0});
  }
  await removeAccount(server, {deleteUser: async () => {}}, 'Casey');
  assert.deepEqual([await deviceIds('u1'), await queue('u1')], [[], undefined]);
  assert.deepEqual(await deviceIds('u2'), ['device-u2']);
});

test('a test goes to that device only, and says when the browser has let go of it', async () => {
  const {service, hub} = await setUp('ann', 'ben');
  await savePushDevice(hub, 'ann', service.device('tablet'));
  assert.deepEqual(await sendTestPush(hub, 'ann', {deviceId: 'device-tablet'}), {});
  assert.deepEqual(
    service.received.map(({deviceId, payload}) => [deviceId, payload.kind, payload.title]),
    [['device-tablet', 'test', 'Notifications are on']],
  );
  assert.equal(await codeOf(sendTestPush(hub, 'ann', {deviceId: 'device-ben'})), 'not-found', 'nobody else’s');
  service.answers = [500, 500];
  assert.equal(await codeOf(sendTestPush(hub, 'ann', {deviceId: 'device-tablet'})), 'unavailable');
  service.answers = [410];
  assert.equal(await codeOf(sendTestPush(hub, 'ann', {deviceId: 'device-tablet'})), 'not-found');
  assert.deepEqual(await deviceIds('ann'), ['device-ann']);
});

// ---- results

test('a win, a loss and a push are told byte for byte the same, in the same minute', async () => {
  const {service, hub} = await setUp('ann', 'ben', 'cat', 'dan');
  await addWeek();
  await addGame('401');
  setSpread('401');
  await addGame('402');
  setSpread('402', -110, {line: -10});
  const bets = [
    await bet(hub, 'ann', '401'),
    await bet(hub, 'ben', '401', 'away'),
    await bet(hub, 'cat', '402', 'home', -10),
  ];
  // dan loses every chip: gone broke is told like everything else
  bets.push(await placeBet(hub, 'dan', slip('401', {isAllIn: true, stake: 1000}, {side: 'away', seenLine: 3.5})));
  setClock(THURSDAY + 6 * HOUR);
  await finish(hub, '401', '402');
  const ends = await Promise.all(bets.map(async ({id}) => (await storedBet(id)).status));
  assert.deepEqual(ends, ['won', 'lost', 'push', 'lost']);
  await sendWaiting(hub);
  assert.equal(service.received.length, 4);
  const asSeen = service.received.map(({text, headers, size}) => {
    const {Authorization: _signature, ...rest} = headers;
    return JSON.stringify({text, rest, size});
  });
  assert.equal(new Set(asSeen).size, 1);
  const {payload, headers} = service.received[0];
  assert.deepEqual(
    [payload.title, payload.body, payload.path],
    ['Your results are in', '1 bet settled. See how it went.', {screen: 'result'}],
  );
  assert.equal(headers.Urgency, 'normal');
  // and what waits in the database for them says nothing either
  const stored = await Promise.all(['ann', 'ben'].map(async (id) => JSON.stringify(await queue(id))));
  assert.ok(!stored.some((text) => /won|lost|push"|payout/.test(text)));
});

test('one message for the whole batch, once the last game is graded, and once however often the run repeats', async () => {
  const {service, hub} = await setUp('ann');
  await addWeek();
  for (const id of ['401', '402', '403']) {
    await addGame(id, {startsAt: THURSDAY + (id === '403' ? 2 * DAY : 3 * HOUR)});
    setSpread(id);
    await bet(hub, 'ann', id);
  }
  setClock(THURSDAY + 6 * HOUR);
  await finish(hub, '401');
  await sendWaiting(hub);
  assert.deepEqual(service.received, [], 'another of hers is still being played');
  passTime(20 * MINUTE);
  await finish(hub, '402');
  // two instances at once, neither of which knows of the other
  await Promise.all([hub, service.connect(server), service.connect(server)].map(sendWaiting));
  await sendWaiting(service.connect(server));
  assert.deepEqual(service.bodies(), ['2 bets settled. See how they went.']);
  // looked at again for corrected scores: nothing new to tell
  await finish(hub, '401', '402');
  await sendWaiting(hub);
  assert.equal(service.received.length, 1);
});

test('a parlay that is lost early waits for its last game like one that is not', async () => {
  const {service, hub} = await setUp('ann', 'ben');
  await addWeek();
  for (const id of ['401', '402']) {
    await addGame(id, {startsAt: THURSDAY + (id === '402' ? 2 * DAY : 3 * HOUR)});
    setSpread(id);
  }
  for (const [memberId, side] of [
    ['ann', 'home'],
    ['ben', 'away'],
  ] as const) {
    const leg = (id: string, of: SelectionSide) => ({
      marketId: id + ':spread',
      side: of,
      seenLine: of === 'home' ? -3.5 : 3.5,
      seenPrice: -110,
    });
    await placeBet(hub, memberId, slip('401', {legs: [leg('401', side), leg('402', 'home')]}));
  }
  setClock(THURSDAY + 6 * HOUR);
  await finish(hub, '401');
  await sendWaiting(hub);
  assert.deepEqual(service.received, []);
  setClock(THURSDAY + 2 * DAY + 3 * HOUR);
  await finish(hub, '402');
  await sendWaiting(hub);
  assert.deepEqual(service.received.map(({deviceId}) => deviceId).sort(), ['device-ann', 'device-ben']);
  assert.equal(new Set(service.received.map(({text}) => text)).size, 1);
});

test('the number on the icon comes from what the phone has shown', async () => {
  const {service, hub} = await setUp('ann');
  await addWeek();
  const ids = [];
  for (const id of ['401', '402']) {
    await addGame(id);
    setSpread(id);
    ids.push((await bet(hub, 'ann', id)).id);
  }
  const j = JSON.stringify({since: THURSDAY - DAY, ids: [ids[0]]});
  await server.firestore.doc('users/ann/docs/sports-hub.seenResults.v1').set({updatedAt: 1, j});
  setClock(THURSDAY + 6 * HOUR);
  await finish(hub, '401', '402');
  await sendWaiting(hub);
  const [{payload}] = service.received;
  assert.deepEqual([payload.body, payload.badge, payload.app_badge], ['1 bet settled. See how it went.', 1, 1]);
});

test('nothing in the night; in the morning one message for all of it', async () => {
  const {service, hub} = await setUp('ann');
  await addWeek();
  for (const id of ['401', '402']) {
    await addGame(id);
    setSpread(id);
    await bet(hub, 'ann', id);
  }
  // 23:30 in New York
  setClock(Date.parse('2026-10-09T03:30:00Z'));
  await finish(hub, '401', '402');
  const morning = Date.parse('2026-10-09T13:00:00Z');
  while (server.now() < morning) {
    await sendWaiting(hub);
    assert.equal(service.received.length, 0);
    passTime(30 * MINUTE);
  }
  await sendWaiting(hub);
  assert.deepEqual(service.bodies(), ['2 bets settled. See how they went.']);
});

test('a minute without news reads nothing', async () => {
  const {hub} = await setUp('ann');
  await sendWaiting(hub);
  const {firestore} = server;
  const silent: Server = {
    ...hub,
    firestore: new Proxy(firestore, {
      get: (_, name) => assert.fail('it asked the database for ' + String(name)),
    }),
  };
  for (let minute = 0; minute < 59; minute++) {
    passTime(MINUTE);
    await sendWaiting(silent);
  }
});

test('the public half of the key is put where phones read it, by the server', async () => {
  const {service, hub} = await setUp();
  await sendWaiting(hub);
  assert.deepEqual(await read('config/push'), {publicKey: service.keys.publicKey});
  assert.equal(JSON.stringify(await read('config/push')).includes(service.keys.privateKey), false);
});

test('without a key nothing is sent, asked or written down', async () => {
  await addWeek();
  await addMember('ann');
  await addGame('401');
  setSpread('401');
  await bet(server, 'ann', '401');
  setClock(THURSDAY + 6 * HOUR);
  await finish(server, '401');
  await sendWaiting(server);
  assert.deepEqual([await queue('ann'), await read('config/push')], [undefined, undefined]);
});

// ---- the push service

test('a dead device is forgotten, a failing service asked once more, and a refusal never repeated', async () => {
  const {service, hub} = await setUp('ann');
  const test = () => codeOf(sendTestPush(hub, 'ann', {deviceId: 'device-ann'}));
  for (const [answers, requests] of [
    [[503], 2],
    [[429], 2],
    [['hangUp'], 2],
    [[500, 'hangUp', 201], 2],
    [[403, 201], 1],
    [[413, 201], 1],
    [[301, 201], 1],
  ] as const) {
    service.requests = 0;
    service.answers = [...answers];
    await test();
    assert.equal(service.requests, requests, String(answers));
  }
  for (const gone of [404, 410]) {
    await savePushDevice(hub, 'ann', service.device('gone' + gone));
    service.answers = [gone];
    service.requests = 0;
    assert.equal(await codeOf(sendTestPush(hub, 'ann', {deviceId: 'device-gone' + gone})), 'not-found');
    assert.deepEqual([service.requests, await deviceIds('ann')], [1, ['device-ann']]);
  }
});

test('a push service that is down fails nothing: bets are graded, and the week goes on', async () => {
  const {service, hub} = await setUp('ann');
  const broken: Server = {...hub, push: {...hub.push!, fetch: async () => Promise.reject(new Error('no way out'))}};
  await addWeek();
  await addGame('401');
  setSpread('401');
  const {id} = await bet(broken, 'ann', '401');
  setClock(THURSDAY + 6 * HOUR);
  await finish(broken, '401');
  await sendWaiting(broken);
  assert.equal((await storedBet(id)).status, 'won');
  assert.deepEqual(service.received, []);
  await sendWaiting(hub);
  assert.deepEqual(service.received, [], 'tried and given up: never twice');
});

test('after a kill switch has cut the billing nothing is sent for an hour', async () => {
  const {service, hub} = await setUp('ann');
  await server.firestore.doc('server/spending').set({cutAt: server.now() - MINUTE, why: 'usage', limitDollars: 5});
  await server.firestore.doc('pushQueue/ann').set({
    memberId: 'ann',
    lookAt: 0,
    results: {a: {at: server.now(), openStartsAt: [], isPractice: false}},
  });
  await sendWaiting(hub);
  assert.equal(await codeOf(sendTestPush(hub, 'ann', {deviceId: 'device-ann'})), 'unavailable');
  assert.equal(service.requests, 0);
  passTime(HOUR + MINUTE);
  await sendWaiting(hub);
  assert.equal(service.received.length, 1);
});

// ---- odds changed

const START = THURSDAY + 4 * HOUR;
async function liveGame() {
  await addWeek();
  await addGame('401', {startsAt: THURSDAY + 3 * HOUR, state: 'live', homeScore: 40, awayScore: 38});
  setSpread('401', -110, {live: true});
  setClock(START);
}
const liveBet = (hub: Server, memberId: string) =>
  placeBet(hub, memberId, slip('401', {stake: 50}, {marketId: '401:spread:live'}));

test('changed odds are said at once, once, for no longer than the answer may take', async () => {
  const {service, hub} = await setUp('ann');
  await savePushDevice(hub, 'ann', {
    ...service.device('quiet'),
    choices: {...ALL_PUSH_KINDS, oddsChanged: false},
  } satisfies PushDevice);
  await liveGame();
  const {id} = await liveBet(hub, 'ann');
  setSpread('401', -130, {live: true});
  await pollLive(hub, 'a');
  await pollLive(service.connect(server), 'b');
  assert.equal(service.received.length, 1);
  const [{payload, headers, deviceId}] = service.received;
  assert.equal(deviceId, 'device-ann', 'only where it is wanted');
  assert.deepEqual([payload.kind, payload.title, payload.path], ['oddsChanged', 'Odds changed', {screen: 'bets'}]);
  assert.match(payload.body, /-3\.5: you have \d+ seconds to accept or decline\.$/);
  assert.equal(headers.Urgency, 'high');
  assert.ok(Number(headers.TTL) <= 30);
  assert.equal(payload.tag, 'oddsChanged:' + id);
});

test('whoever has a live board on screen is not told of changed odds; in the night everyone else is', async () => {
  const {service, hub} = await setUp('ann', 'ben');
  await liveGame();
  // 2:00 in New York
  setClock(Date.parse('2026-10-09T06:00:00Z'));
  await liveBet(hub, 'ann');
  await liveBet(hub, 'ben');
  setSpread('401', -130, {live: true});
  await server.realtime.ref('watching/401/ann').set(true);
  await pollLive(hub, 'a');
  assert.deepEqual(
    service.received.map(({deviceId}) => deviceId),
    ['device-ben'],
  );
});

test('a bet that stands at its price or better is no news', async () => {
  const {service, hub} = await setUp('ann');
  await liveGame();
  await liveBet(hub, 'ann');
  setSpread('401', 100, {live: true});
  await pollLive(hub, 'a');
  assert.equal(service.requests, 0);
});

test('a push service that hangs holds up no hold', async () => {
  const {service, hub} = await setUp('ann');
  await liveGame();
  const {id} = await liveBet(hub, 'ann');
  setSpread('401', -130, {live: true});
  let letGo = () => {};
  const hanging = new Promise<void>((resolve) => (letGo = resolve));
  hub.push!.fetch = async (...request) => {
    await hanging;
    return service.fetch(...request);
  };
  const seen: string[] = [];
  const running: Server = {
    ...hub,
    sleep: async (ms) => {
      await server.sleep(ms);
      seen.push((await storedBet(id)).status);
      if (seen.at(-1) === 'rejected') letGo();
    },
  };
  // the offer runs out in the next run, while the first message still hangs
  const first = pollLive(running, 'a');
  while (seen.length < 5) await new Promise((resolve) => setTimeout(resolve, 20));
  letGo();
  await first;
  assert.ok(seen.includes('oddsChanged'), 'the rounds went on');
});

// ---- the week and the playoffs

test('betting closes: everyone with a phone hears it once, unless nobody bet', async () => {
  const {service, hub} = await setUp('ann', 'ben');
  await addMember('cat');
  await addWeek();
  await addGame('500', {startsAt: MONDAY_NIGHT, league: 'nfl'});
  setSpread('500');
  await bet(hub, 'ann', '500');
  setClock(MONDAY_NIGHT + MINUTE);
  const run = () => runWeeks(hub, createWeekMemory());
  await run();
  await sendWaiting(hub);
  // a run cut off before the week was marked closed does it again
  await server.firestore.doc('weeks/s1-w1').update({status: 'open'});
  await run();
  await sendWaiting(hub);
  assert.deepEqual(service.received.map(({deviceId}) => deviceId).sort(), ['device-ann', 'device-ben']);
  assert.deepEqual(new Set(service.bodies()), new Set(['Everyone’s bets are visible now.']));
  assert.equal(await queue('cat'), undefined, 'nothing is written for someone without a phone');
});

test('a week nobody bet in closes in silence', async () => {
  const {service, hub} = await setUp('ann');
  await addWeek();
  setClock(MONDAY_NIGHT + MINUTE);
  await runWeeks(hub, createWeekMemory());
  await sendWaiting(hub);
  assert.equal(service.requests, 0);
});

test('the playoffs: a matchup without a spoiler, and a champion without a name', async () => {
  const profits: Record<string, number> = {ann: 400, ben: 300, cat: 200, dan: 100, eve: 50};
  const {service, hub} = await setUp(...Object.keys(profits));
  const {firestore} = server;
  await runWeeks(hub, createWeekMemory());
  const told: Record<number, string[]> = {};
  for (let number = 1; number <= 9; number++) {
    const week = (await read<StoredWeek>('weeks/s1-w' + number)) as StoredWeek;
    for (const [memberId, profit] of Object.entries(profits)) {
      for (let n = 0; n < 5; n++) {
        const id = `${memberId}.${week.id}-${n}`;
        const stored = {id, memberId, stake: 150, weekId: week.id, status: 'won', isStakePublic: true, legs: []};
        await firestore.doc('bets/' + id).set({...stored, isPractice: false});
      }
      const id = `${week.id}-${memberId}:payout`;
      const entry = {id, memberId, weekId: week.id, betId: 'x', kind: 'payout', chips: profit, at: 1};
      await firestore.doc('ledger/' + id).set(entry);
    }
    // ben and dan have results they have not watched; the others have none waiting
    for (const memberId of ['ben', 'dan'])
      await firestore.doc('pushQueue/' + memberId).set(
        {
          memberId,
          lookAt: 0,
          results: {[week.id]: {at: week.finalizesAt - HOUR, openStartsAt: [], isPractice: false}},
          devices: {['device-' + memberId]: {told: [week.id], sentAt: []}},
        },
        {merge: false},
      );
    setClock(week.finalizesAt + MINUTE);
    await runWeeks(hub, createWeekMemory());
    service.received.length = 0;
    await sendWaiting(hub);
    assert.equal(service.received.length, 0, 'not at 6:00');
    setClock(week.finalizesAt + 3 * HOUR);
    await sendWaiting(hub);
    told[number] = service.received
      .map(({deviceId, payload}) => `${deviceId.slice(7)}: ${payload.title}. ${payload.body}`)
      .sort();
  }
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((number) => told[number]).flat(), []);
  assert.deepEqual(told[7], [
    'ann: Your playoff matchup is set. You play dan this week.',
    'ben: The playoff bracket is set. See this week’s matchups.',
    'cat: Your playoff matchup is set. You play ben this week.',
    'dan: The playoff bracket is set. See this week’s matchups.',
    // eve is not in it, and has watched her results: the app has told her
  ]);
  // ben went through and dan went out: told the same
  assert.deepEqual(told[8], [
    'ann: Your playoff matchup is set. You play ben this week.',
    'ben: The playoff bracket is set. See this week’s matchups.',
    'dan: The playoff bracket is set. See this week’s matchups.',
  ]);
  assert.deepEqual(
    told[9],
    Object.keys(profits).map((id) => `${id}: The season has a champion. The final is settled. See who won it.`),
  );
});

test('Monday’s late results and Tuesday’s news come as one message at 9:00', async () => {
  const {service, hub} = await setUp('ann');
  await addWeek({number: 7});
  await addMember('ben');
  for (const [id, startsAt] of [
    ['401', THURSDAY + 3 * HOUR],
    ['500', MONDAY_NIGHT],
  ] as const) {
    await addGame(id, {startsAt});
    setSpread(id);
    await bet(hub, 'ann', id);
    await bet(hub, 'ben', id, 'away');
  }
  setClock(MONDAY_NIGHT + 4 * HOUR);
  await findOverdueGames(hub);
  await finish(hub, '401', '500');
  await sendWaiting(hub);
  setClock(NEXT_TUESDAY + MINUTE);
  await runWeeks(hub, createWeekMemory());
  await sendWaiting(hub);
  assert.equal(service.requests, 0);
  setClock(TUESDAY_NINE + SECOND);
  await sendWaiting(hub);
  assert.equal(service.received.length, 1);
  assert.match(service.bodies()[0], /^2 bets settled\. /);
});
