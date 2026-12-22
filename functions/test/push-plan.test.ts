// When a member may be told and in which words, without a database: quiet hours, the daily limit, batches, spoilers.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ALL_PUSH_KINDS, PUSH_KINDS} from '../../src/model/push.ts';
import type {StoredDevice} from '../src/push/devices.ts';
import {
  newsMessage,
  oddsChangedMessage,
  payloadOf,
  resultsMessage,
  TEST_MESSAGE,
  type News,
} from '../src/push/messages.ts';
import {MOST_A_DAY, planSends, type PushQueue, type QueuedResult, type Situation} from '../src/push/plan.ts';
import {awakeAt, isTimeZone, quietStartsAt} from '../src/push/quietHours.ts';
import {isPushEndpoint} from '../src/push/sender.ts';
import {DAY, HOUR, MINUTE, NEVER} from '../src/server.ts';

const at = (iso: string) => Date.parse(iso);
/** Saturday, 15:00 in New York */
const NOW = at('2026-10-10T19:00:00Z');
const device = (change: Partial<StoredDevice> = {}): StoredDevice => ({
  deviceId: 'phone',
  memberId: 'ann',
  endpoint: 'https://web.push.apple.com/x',
  keys: {p256dh: '', auth: ''},
  choices: ALL_PUSH_KINDS,
  timeZone: 'America/New_York',
  addedAt: 0,
  seenAt: 0,
  ...change,
});
const result = (change: Partial<QueuedResult> = {}): QueuedResult => ({
  at: NOW - MINUTE,
  openStartsAt: [],
  isPractice: false,
  ...change,
});
const queue = (change: Partial<PushQueue> = {}): PushQueue => ({memberId: 'ann', lookAt: 0, ...change});
const plan = (waiting: PushQueue, change: Partial<Situation> = {}) =>
  planSends(waiting, {
    devices: [device()],
    ridingStartsAt: [],
    isHoldRunning: false,
    watched: null,
    now: NOW,
    ...change,
  });

test('quiet from 23:00 to 9:00 on the device’s own clock', () => {
  const zones: [string, string, string][] = [
    ['America/New_York', '2026-10-11T03:00:00Z', '2026-10-11T13:00:00Z'],
    ['America/New_York', '2026-10-11T12:59:59Z', '2026-10-11T13:00:00Z'],
    ['America/Los_Angeles', '2026-10-11T13:00:00Z', '2026-10-11T16:00:00Z'],
    ['Europe/Berlin', '2026-10-10T21:30:00Z', '2026-10-11T07:00:00Z'],
    ['Asia/Kolkata', '2026-10-10T19:00:00Z', '2026-10-11T03:30:00Z'],
    ['Pacific/Kiritimati', '2026-10-10T18:00:00Z', '2026-10-10T19:00:00Z'],
    // the clocks go back at 2:00: a night of eleven hours
    ['America/New_York', '2026-11-01T03:30:00Z', '2026-11-01T14:00:00Z'],
    // and forward: one of nine
    ['America/New_York', '2027-03-14T04:30:00Z', '2027-03-14T13:00:00Z'],
    ['Europe/Berlin', '2027-03-27T22:15:00Z', '2027-03-28T07:00:00Z'],
    // half an hour at a time
    ['Australia/Lord_Howe', '2026-10-03T13:00:00Z', '2026-10-03T22:00:00Z'],
  ];
  for (const [zone, night, morning] of zones)
    assert.equal(new Date(awakeAt(at(night), zone)).toISOString(), new Date(at(morning)).toISOString(), zone + night);
  assert.equal(awakeAt(NOW, 'America/New_York'), NOW, 'the afternoon is free');
  assert.equal(awakeAt(at('2026-10-11T13:00:00Z'), 'America/New_York'), at('2026-10-11T13:00:00Z'), 'and so is 9:00');
  const justBefore = at('2026-10-11T02:59:30Z');
  assert.equal(awakeAt(justBefore, 'America/New_York'), at('2026-10-11T13:00:00Z'), 'it would arrive after 23:00');
  assert.equal(quietStartsAt(at('2026-11-01T05:30:00Z'), 'America/New_York'), at('2026-11-02T04:00:00Z'));
  // every hour of a year
  for (let hour = 0; hour < 365 * 24; hour++) {
    const now = NOW + hour * HOUR;
    for (const zone of ['America/New_York', 'Europe/London', 'Australia/Sydney']) {
      const free = awakeAt(now, zone);
      const shown = Number(
        new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', hour: 'numeric'}).format(free),
      );
      assert.ok(shown >= 9 && shown < 23 && free - now <= 11 * HOUR, `${zone} ${new Date(now).toISOString()}`);
    }
  }
  assert.ok(isTimeZone('America/Argentina/Buenos_Aires') && isTimeZone('Etc/GMT+5'));
  for (const bad of ['Mars/Base', '', 7, null, 'x'.repeat(80)]) assert.ok(!isTimeZone(bad), String(bad));
});

test('at night results wait for 9:00 and come as one, and a phone that is off never lights up in the night', () => {
  const night = at('2026-10-11T04:00:00Z');
  const waiting = queue({results: {a: result({at: night - HOUR}), b: result({at: night - MINUTE})}});
  const held = plan(waiting, {now: night});
  assert.deepEqual([held.sends, held.next.lookAt], [[], at('2026-10-11T13:00:00Z')]);
  const {sends, next} = plan(held.next, {now: held.next.lookAt});
  assert.deepEqual(
    sends.map(({message}) => message.body),
    ['2 bets settled. See how they went.'],
  );
  assert.deepEqual([next.lookAt, sends[0].ttl], [NEVER, 12 * 3600]);
  const evening = at('2026-10-12T01:00:00Z');
  const late = plan(queue({results: {c: result({at: evening})}}), {now: evening});
  assert.equal(late.sends[0].ttl, 2 * 3600, 'until 23:00 and no longer');
});

test('two phones in two time zones are told each in their own day', () => {
  const phones = [device(), device({deviceId: 'tablet', timeZone: 'Asia/Tokyo'})];
  const first = plan(queue({results: {a: result()}}), {devices: phones});
  assert.deepEqual(
    first.sends.map(({deviceId}) => deviceId),
    ['phone'],
  );
  assert.equal(first.next.lookAt, at('2026-10-11T00:00:00Z'));
  const second = plan(first.next, {devices: phones, now: first.next.lookAt});
  assert.deepEqual(
    second.sends.map(({deviceId}) => deviceId),
    ['tablet'],
  );
  assert.deepEqual(plan({...second.next, lookAt: 0}, {devices: phones, now: NOW + DAY}).sends, []);
});

test('three a day, and the fourth waits', () => {
  let waiting = queue();
  let now = at('2026-10-10T14:00:00Z');
  const first = now;
  let sent = 0;
  for (let batch = 0; batch < 5; batch++, now += 2 * HOUR) {
    waiting = {...waiting, lookAt: 0, results: {...waiting.results, ['b' + batch]: result({at: now})}};
    const {sends, next} = plan(waiting, {now});
    sent += sends.length;
    waiting = next;
  }
  assert.equal(sent, MOST_A_DAY);
  assert.equal(waiting.lookAt, first + DAY);
  assert.equal(plan(waiting, {now: first + DAY}).sends[0].message.body, '2 bets settled. See how they went.');
});

test('results wait for games in play or about to start, not for far off ones', () => {
  const results = {a: result()};
  const isTold = (change: Partial<Situation>) => plan(queue({results}), change).sends.length === 1;
  assert.ok(isTold({}));
  assert.ok(!isTold({ridingStartsAt: [NOW - HOUR]}));
  assert.ok(!isTold({ridingStartsAt: [NOW + HOUR, NOW + DAY]}));
  assert.ok(!isTold({isHoldRunning: true}));
  assert.ok(isTold({ridingStartsAt: [NOW + 5 * HOUR]}), 'a batch of its own');
  assert.ok(isTold({ridingStartsAt: [NOW - 13 * HOUR]}), 'a game that never ends holds nothing up');
  const {next} = plan(queue({results}), {ridingStartsAt: [NOW - HOUR]});
  assert.ok(next.lookAt > NOW && next.lookAt <= NOW + 3 * HOUR, 'looked at again whatever happens');
});

test('a parlay lost early is told no sooner and holds the others up no less than one still alive', () => {
  for (const second of [NOW - HOUR, NOW + HOUR, NOW + DAY]) {
    // the first leg lost, the second still to be played; or the first leg won, and the bet riding
    const lost = plan(queue({results: {single: result(), parlay: result({openStartsAt: [second]})}}));
    const alive = plan(queue({results: {single: result()}}), {ridingStartsAt: [second]});
    assert.deepEqual(lost.sends, alive.sends);
    assert.equal(lost.next.lookAt, alive.next.lookAt);
  }
  const alone = plan(queue({results: {parlay: result({openStartsAt: [NOW + DAY]})}}));
  assert.deepEqual([alone.sends, alone.next.lookAt], [[], NEVER], 'nothing at all until its last game');
});

test('the badge is what is left to watch, and only when the phone has said what it has shown', () => {
  const results = {a: result(), b: result(), c: result({isPractice: true})};
  const unknown = plan(queue({results})).sends[0].message;
  assert.deepEqual([unknown.body, 'badge' in unknown], ['2 bets settled. See how they went.', false]);
  const known = plan(queue({results}), {watched: {since: 0, ids: ['a']}}).sends[0].message;
  assert.deepEqual([known.body, known.badge], ['2 bets settled. See how they went.', 2]);
  assert.deepEqual(plan(queue({results}), {watched: {since: 0, ids: ['a', 'b']}}).sends, [], 'all watched already');
  assert.deepEqual(plan(queue({results}), {watched: {since: NOW, ids: []}}).sends, []);
  // a second batch replaces the first on the lock screen, so it counts both
  const first = plan(queue({results: {a: result()}}), {watched: {since: 0, ids: []}});
  const more = {...first.next, results: {...first.next.results, b: result({at: NOW + HOUR})}};
  assert.equal(plan(more, {watched: {since: 0, ids: []}, now: NOW + HOUR}).sends[0].message.badge, 2);
});

test('after going broke there are only practice bets, and nothing calls anyone back for those', () => {
  assert.deepEqual(plan(queue({results: {a: result({isPractice: true})}})).sends, []);
});

test('nothing from before a device was added, and nothing its owner turned off', () => {
  const results = {a: result({at: NOW - HOUR})};
  assert.deepEqual(plan(queue({results}), {devices: [device({addedAt: NOW - MINUTE})]}).sends, []);
  const off = [device({choices: {...ALL_PUSH_KINDS, results: false}})];
  const {sends, next} = plan(queue({results}), {devices: off});
  assert.deepEqual(sends, []);
  assert.deepEqual(plan({...next, lookAt: 0}).sends, [], 'turned on again, old results do not pour in');
});

test('whoever has results to watch is told the same about the bracket, through or out', () => {
  const news = (rival: string | null) => ({
    p: {kind: 'playoffs', what: 'matchups', rival, at: NOW, until: NOW + DAY} as const,
  });
  const held = {results: {a: result()}};
  const [through, out] = ['Casey', null].map((rival) => plan(queue({...held, news: news(rival)})).sends);
  assert.deepEqual(through, out);
  assert.equal(through[0].message.body, '1 bet settled. The playoff bracket is set.');
  const told = {...held, devices: {phone: {told: ['a'], sentAt: []}}};
  const [later, laterOut] = ['Casey', null].map((rival) => plan(queue({...told, news: news(rival)})).sends);
  assert.deepEqual(later, laterOut);
  assert.equal(later[0].message.title, 'The playoff bracket is set');
  // everything watched: the app shows who is next, so the notification may
  const watched = {since: 0, ids: ['a']};
  assert.equal(
    plan(queue({...held, news: news('Casey')}), {watched}).sends[0].message.body,
    'You play Casey this week.',
  );
  assert.deepEqual(plan(queue({...held, news: news(null)}), {watched}).sends, []);
  assert.deepEqual(plan(queue({news: news('Casey')}), {now: NOW + 2 * DAY}).sends, [], 'old news is no news');
});

test('the texts: short, no exclamation marks, no word of winning or losing, no invitation, silent', () => {
  const news: News[] = [
    {kind: 'betsRevealed'},
    {kind: 'playoffs', what: 'champion'},
    {kind: 'playoffs', what: 'matchups', rival: 'Casey'},
  ];
  const leg = {label: 'Chiefs -3.5'};
  const legs = [leg] as unknown as Parameters<typeof oddsChangedMessage>[0]['legs'];
  const messages = [
    TEST_MESSAGE,
    oddsChangedMessage({id: 'b', legs}, 30),
    oddsChangedMessage({id: 'b', legs: [...legs, ...legs]}, 30),
    ...news.flatMap((one) => [true, false].map((isHeld) => newsMessage(one, isHeld))),
    ...news.map((one) => resultsMessage(3, newsMessage(one, true), 3)),
    resultsMessage(1, null, undefined),
  ].filter((message) => message !== null);
  assert.equal(messages[1].body, 'Chiefs -3.5: you have 30 seconds to accept or decline.');
  for (const message of messages) {
    const words = `${message.title} ${message.body}`;
    assert.ok(words.length <= 90, words);
    assert.doesNotMatch(
      words,
      /!|\bwins?\b|\blos[st]|\blose|push|void|chips|profit|place a bet|bet now|\p{Emoji_Presentation}/iu,
    );
    assert.ok(message.kind === 'test' || PUSH_KINDS.includes(message.kind));
    const payload = payloadOf(message);
    assert.deepEqual([payload.web_push, payload.notification.silent], [8030, true]);
    assert.equal(payload.notification.navigate, 'https://sports-hub-club.web.app/?open=' + message.path.screen);
    assert.deepEqual([payload.notification.title, payload.notification.body], [message.title, message.body]);
    assert.equal(payload.app_badge, message.badge);
  }
});

test('only the known push services are ever called', () => {
  for (const good of [
    'https://web.push.apple.com/QGx',
    'https://api.push.apple.com/3/device/x',
    'https://fcm.googleapis.com/fcm/send/abc:APA91',
    'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
    'https://wns2-by3p.notify.windows.com/w/?token=BQY%3d',
  ])
    assert.ok(isPushEndpoint(good), good);
  for (const bad of [
    'http://web.push.apple.com/x',
    'https://web.push.apple.com:8443/x',
    'https://web.push.apple.com@evil.example/x',
    'https://user:pass@web.push.apple.com/x',
    'https://web.push.apple.com.evil.example/x',
    'https://evilpush.apple.com/x',
    'https://fcm.googleapis.com.evil.example/',
    'https://storage.googleapis.com/x',
    'https://notify.windows.com.evil.example/x',
    'https://evil.example/#.push.apple.com',
    'https://evil.example\\.push.apple.com/',
    'https://metadata.google.internal/',
    'https://127.0.0.1/',
    'https://web.push.apple.com/\n',
    'HTTPS://WEB.PUSH.APPLE.COM/x',
    'https://web.push.apple.com/' + 'x'.repeat(1500),
    '',
    null,
    {},
  ])
    assert.ok(!isPushEndpoint(bad), String(bad));
});
