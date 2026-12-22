/* pushQueue/{memberId}: what a member has not been told yet. Everything is put in with a write that can be repeated, in
   the same transaction or batch as what it is about; runSeason, once a minute, sends what is due. In a minute without
   news it reads nothing: whatever is put in comes from the same function, which remembers when to look next. */
import type {Transaction, WriteBatch} from 'firebase-admin/firestore';
import config from '../../../app.config.ts';
import {championOf, REGULAR_WEEKS} from '../../../src/model/season.ts';
import type {Member, WeekResult} from '../../../src/model/types.ts';
import {DAY, HOUR, inLanes, MINUTE, readAll, SECOND, type Server, type StoredBet, type StoredWeek} from '../server.ts';
import type {StoredSeason} from '../weeks/season.ts';
import {forgetDevice, readDevices} from './devices.ts';
import type {News} from './messages.ts';
import {planSends, type PushQueue, type QueuedNews, type QueuedResult, type Watched} from './plan.ts';
import {isSendingStopped, sendTo, type Push} from './sender.ts';

const MOST_MEMBERS_A_RUN = 200;
/** push services that hang hold up the next minute's grading no longer than this; the rest is told then */
const LONGEST_RUN = 25 * SECOND;

export const queueOf = (server: Server, memberId: string) => server.firestore.doc('pushQueue/' + memberId);

// ---- putting in

const openStartsAt = ({legs}: Pick<StoredBet, 'legs'>) =>
  legs.filter(({result}) => result === 'open').map(({gameStartsAt}) => gameStartsAt);

/** With every change of a bet (writeBet.ts). Says that it is settled, never how. */
export function queueResult(server: Server, transaction: Transaction, before: StoredBet | null, next: StoredBet): void {
  const {push} = server;
  if (!push || !before) return;
  const isGraded = next.legs.some(({result}, index) => result !== before.legs[index].result);
  // one that was complete already is a corrected score
  const wasComplete = !before.isUnsettled && !openStartsAt(before).length;
  if (!isGraded || wasComplete) return;
  const {id, memberId, isPractice} = next;
  const result: QueuedResult = {at: server.now(), openStartsAt: openStartsAt(next), isPractice};
  // a leg graded while the bet rides on may still be the last game others were waiting for
  const change = next.isUnsettled ? {} : {results: {[id]: result}};
  transaction.set(queueOf(server, memberId), {memberId, lookAt: 0, ...change}, {merge: true});
  push.wakeAt = 0;
}

function queueNews(server: Server, batch: WriteBatch, memberId: string, id: string, news: News, until: number): void {
  const queued: QueuedNews = {...news, at: server.now(), until};
  batch.set(queueOf(server, memberId), {memberId, lookAt: 0, news: {[id]: queued}}, {merge: true});
}

/** betting has closed and every bet is public */
export async function queueRevealed(server: Server, week: Pick<StoredWeek, 'id' | 'finalizesAt'>): Promise<void> {
  const {push, firestore} = server;
  // a week without Monday games closes as it ends: its results are the news then
  if (!push || server.now() >= week.finalizesAt) return;
  const weekBets = firestore.collection('bets').where('weekId', '==', week.id);
  if ((await weekBets.limit(1).select().get()).empty) return;
  const devices = await firestore.collectionGroup('devices').select('memberId').get();
  const memberIds = new Set(devices.docs.map((device) => device.get('memberId') as string));
  const batch = firestore.batch();
  for (const memberId of memberIds)
    queueNews(server, batch, memberId, week.id + ':betsRevealed', {kind: 'betsRevealed'}, week.finalizesAt);
  await batch.commit();
  push.wakeAt = 0;
}

/** In the batch that makes a week final: the matchups of the round to come, or that the season is won. */
export function queuePlayoffs(
  server: Server,
  batch: WriteBatch,
  {
    week,
    season,
    members,
    seasonResults,
  }: {
    week: StoredWeek;
    season: StoredSeason;
    members: readonly Member[];
    seasonResults: readonly WeekResult[];
  },
): void {
  const {push} = server;
  const {bracket} = season;
  if (!push || !bracket.length) return;
  const until = server.now() + 2 * DAY;
  const tell = (memberId: string, news: News) => queueNews(server, batch, memberId, week.id + ':playoffs', news, until);
  push.wakeAt = 0;
  if (season.isFinished) {
    if (championOf(bracket)) for (const {id} of members) tell(id, {kind: 'playoffs', what: 'champion'});
    return;
  }
  // everyone who could have got through, not only whoever did: hearing nothing would say that one is out
  const round = week.number - REGULAR_WEEKS;
  const contenders =
    round > 0
      ? bracket.filter((match) => match.round === round).flatMap((match) => [match.higherSeedId, match.lowerSeedId])
      : seasonResults.filter(({settledBets}) => settledBets > 0).map(({memberId}) => memberId);
  const usernames = new Map(members.map(({id, username}) => [id, username]));
  for (const memberId of new Set(contenders)) {
    if (!memberId || !usernames.has(memberId)) continue;
    const next = bracket.find(
      (match) => match.round === round + 1 && [match.higherSeedId, match.lowerSeedId].includes(memberId),
    );
    const rivalId = next && (next.higherSeedId === memberId ? next.lowerSeedId : next.higherSeedId);
    const rival = rivalId ? (usernames.get(rivalId) ?? 'a former member') : null;
    tell(memberId, {kind: 'playoffs', what: 'matchups', rival});
  }
}

// ---- sending

/** config/push: the public half of the key, where phones read it */
async function publishKey({firestore}: Server, push: Push): Promise<void> {
  if (push.isKeyPublished) return;
  const reference = firestore.doc('config/push');
  const {publicKey} = push.keys;
  if ((await reference.get()).get('publicKey') !== publicKey) await reference.set({publicKey});
  push.isKeyPublished = true;
}

/** the phone's own list of results it has shown (src/app/unseenResults.svelte.ts), as far as it has synced */
async function readWatched({firestore}: Server, memberId: string): Promise<Watched> {
  const saved: unknown = (await firestore.doc(`users/${memberId}/docs/${config.slug}.seenResults.v1`).get()).get('j');
  try {
    const {since, ids} = JSON.parse(saved as string) as {since?: unknown; ids?: unknown};
    return typeof since === 'number' && Array.isArray(ids) ? {since, ids: ids.map(String)} : null;
  } catch {
    return null;
  }
}

async function tellMember(server: Server, push: Push, {memberId}: PushQueue): Promise<void> {
  const reference = queueOf(server, memberId);
  const found = await readDevices(server, memberId);
  const ownBets = server.firestore.collection('bets').where('memberId', '==', memberId);
  const [riding, watched] = found.length
    ? await Promise.all([readAll<StoredBet>(ownBets.where('isUnsettled', '==', true)), readWatched(server, memberId)])
    : [[], null];
  const counting = riding.filter(({isPractice}) => !isPractice);
  const sends = await server.firestore.runTransaction(async (transaction) => {
    const fresh = (await transaction.get(reference)).data() as PushQueue | undefined;
    const now = server.now();
    // another run was here first
    if (!fresh || fresh.lookAt > now) return [];
    const plan = planSends(fresh, {
      devices: found.map(({device}) => device),
      ridingStartsAt: counting.flatMap(openStartsAt),
      isHoldRunning: counting.some(({status}) => status !== 'open'),
      watched,
      now,
    });
    transaction.set(reference, plan.next);
    return plan.sends;
  });
  await Promise.all(
    sends.map(async ({deviceId, message, ttl}) => {
      const to = found.find(({device}) => device.deviceId === deviceId);
      if (!to) return;
      const outcome = await sendTo(server, push, to.device, message, {ttl, urgency: 'normal'});
      if (outcome === 'gone') await forgetDevice(to);
    }),
  );
}

/** Once a minute (runSeason). Never throws. */
export async function sendWaiting(server: Server): Promise<void> {
  const {push} = server;
  const now = server.now();
  if (!push) return;
  try {
    await publishKey(server, push);
    if (now < push.wakeAt) return;
    if (await isSendingStopped(server, push)) {
      push.wakeAt = now + 10 * MINUTE;
      return;
    }
    const queues = server.firestore.collection('pushQueue');
    let hasFailed = false;
    const due = await readAll<PushQueue>(queues.where('lookAt', '<=', now).limit(MOST_MEMBERS_A_RUN));
    await inLanes(due, async (queue) => {
      if (server.now() - now > LONGEST_RUN) return;
      try {
        await tellMember(server, push, queue);
      } catch (error) {
        hasFailed = true;
        console.error('Telling a member failed', error);
      }
    });
    const [next] = await readAll<PushQueue>(queues.orderBy('lookAt').limit(1));
    // once an hour in any case: another instance may have put something in
    push.wakeAt = Math.max(hasFailed ? now + 5 * MINUTE : now, Math.min(next?.lookAt ?? Infinity, now + HOUR));
  } catch (error) {
    push.wakeAt = now + 5 * MINUTE;
    console.error('Sending notifications failed', error);
  }
}
