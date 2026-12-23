/* Takes one person out: their sign-in, profile, name, bets and settings. Run by the owner from
   functions/scripts/remove-account.js, never by the app. Finished weeks keep the results others earned against them. */
import type {Auth} from 'firebase-admin/auth';
import type {CardTable, DailyCard} from '../../../src/model/dailyCard.ts';
import type {Member} from '../../../src/model/types.ts';
import {withoutMember, type WeekOfGroupParlays} from '../../../src/model/groupParlay.ts';
import {usernameKey} from '../../../src/model/username.ts';
import {devicesOf} from '../push/devices.ts';
import {queueOf} from '../push/queue.ts';
import {serverNote, writeInBatches, type Server} from '../server.ts';
import {memberCountNote, type NameHolder} from './profile.ts';

/** `isKeptOut`: their Google account cannot sign up again */
export async function removeAccount(
  server: Server,
  auth: Pick<Auth, 'deleteUser'>,
  username: string,
  {isKeptOut = false} = {},
): Promise<string> {
  const {firestore, realtime} = server;
  const nameReference = firestore.doc('usernames/' + usernameKey(username));
  const holder = (await nameReference.get()).data() as NameHolder | undefined;
  // a name they have dropped is not what anyone is called
  if (!holder || holder.freeAt) throw new Error(`Nobody is called ${username}`);
  const {memberId} = holder;
  // the sign-in first, so nothing they do now can bring a document back; gone already is fine: this may be a second try
  await auth.deleteUser(memberId).catch((error: {code?: string}) => {
    if (error.code !== 'auth/user-not-found') throw error;
  });
  await realtime.ref('members/' + memberId).remove();
  // before the profile goes, so there is no moment to sign up again in
  if (isKeptOut) {
    const {docs} = await firestore.collection('identities').where('memberId', '==', memberId).get();
    for (const {ref} of docs) await ref.set({memberId: 'removed:' + usernameKey(username)});
  }
  const memberReference = firestore.doc('members/' + memberId);
  await firestore.runTransaction(async (transaction) => {
    const [found, counted] = await transaction.getAll(memberReference, memberCountNote(server));
    if (!found.exists) return;
    transaction.delete(found.ref);
    transaction.set(counted.ref, {count: Math.max(0, ((counted.data()?.count as number | undefined) ?? 1) - 1)});
  });
  for (const ref of await firestore.collection('groupParlays').listDocuments())
    await firestore.runTransaction(async (transaction) => {
      const stored = (await transaction.get(ref)).data() as WeekOfGroupParlays | undefined;
      if (stored?.parlays.some(({legs}) => legs.some((leg) => leg.memberId === memberId)))
        transaction.update(ref, {parlays: withoutMember(stored.parlays, memberId)});
    });
  const own = ['bets', 'publicBets', 'ledger', 'feed', 'identities'].map((name) =>
    firestore.collection(name).where('memberId', '==', memberId).select().get(),
  );
  const weeks = await firestore.collection('weeks').select().get();
  const references = [
    ...(await Promise.all(own)).flatMap(({docs}) => docs.map(({ref}) => ref)),
    ...weeks.docs.map(({ref}) => ref.collection('bankrolls').doc(memberId)),
    ...weeks.docs.map(({ref}) => ref.collection('cardPicks').doc(memberId)),
    ...(await firestore.collection(`users/${memberId}/docs`).listDocuments()),
    ...(await devicesOf(server, memberId).listDocuments()),
    queueOf(server, memberId),
    firestore.doc('history/' + memberId),
    serverNote(server, 'username-' + memberId),
  ];
  await writeInBatches(
    server,
    references.map((reference) => (batch) => batch.delete(reference)),
  );
  await leaveCards(server, memberId);
  // the name last: until it goes, the script can be run again
  await nameReference.delete();
  return memberId;
}

/** takes them off every card and out of its tables, which name members in lists no query finds. After their picks are
    deleted, so that no game starting meanwhile puts them back */
async function leaveCards({firestore}: Server, memberId: string): Promise<void> {
  const isOther = (one: string | {memberId: string}) => (typeof one === 'string' ? one : one.memberId) !== memberId;
  const change = async <Stored extends object>(name: string, without: (stored: Stored) => Stored) => {
    const {docs} = await firestore.collection(name).get();
    for (const {ref} of docs.filter((one) => JSON.stringify(one.data()).includes(`"${memberId}"`)))
      await firestore.runTransaction(async (transaction) => {
        const found = await transaction.get(ref);
        transaction.set(ref, without(found.data() as Stored));
      });
  };
  await change<DailyCard>('cards', (card) => ({
    ...card,
    runsBefore: Object.fromEntries(Object.entries(card.runsBefore).filter(([id]) => isOther(id))),
    games: card.games.map((game) => ({
      ...game,
      takers: game.takers && {home: game.takers.home.filter(isOther), away: game.takers.away.filter(isOther)},
    })),
  }));
  await change<CardTable>('cardTables', (table) => ({
    ...table,
    rows: table.rows.filter(isOther),
    carried: table.carried.filter(isOther),
  }));
}

/** typed so that a caller can show who is about to go */
export async function findAccount(server: Server, username: string): Promise<Member | null> {
  const holder = (await server.firestore.doc('usernames/' + usernameKey(username)).get()).data() as
    NameHolder | undefined;
  if (!holder || holder.freeAt) return null;
  return ((await server.firestore.doc('members/' + holder.memberId).get()).data() as Member | undefined) ?? null;
}
