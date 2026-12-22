/* Signing up and changing a name. usernames/{lowercase} holds each name, claimed in the same transaction, so two people
   can never share one. */
import {createHash} from 'node:crypto';
import type {Transaction} from 'firebase-admin/firestore';
import type {Member} from '../../../src/model/types.ts';
import {usernameKey, usernameLook, usernameProblem} from '../../../src/model/username.ts';
import {bankrollOf, weeklyBankroll} from '../bets/writeBet.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {DAY, readNewestWeek, serverNote, type Server} from '../server.ts';

/** how often a member may take another name */
const NAME_CHANGE_INTERVAL = 7 * DAY;

/** how long a dropped name is still theirs: long enough that nobody is taken for the one who had it */
export const NAME_KEPT_FOR = 30 * DAY;

/** usernames/{key} */
export interface NameHolder {
  memberId: string;
  claimedAt: number;
  /** only on a name its member has dropped: when anyone else may take it */
  freeAt?: number;
}
const usernameOf = (server: Server, username: string) => server.firestore.doc('usernames/' + usernameKey(username));
/** Refuses a name somebody else holds, or one that looks the same. Reads every name, which is seldom. Returns the ones like it
    that are free again, to be deleted. */
async function refuseTakenName(server: Server, transaction: Transaction, username: string, memberId: string) {
  const {docs} = await transaction.get(server.firestore.collection('usernames'));
  const look = usernameLook(username);
  const alike = docs.filter((name) => usernameLook(name.id) === look);
  const isFree = ({freeAt = Infinity}: NameHolder) => freeAt <= server.now();
  const others = alike.filter((name) => (name.data() as NameHolder).memberId !== memberId);
  if (others.some((name) => !isFree(name.data() as NameHolder))) throw new Refusal('usernameTaken');
  return others.map(({ref}) => ref);
}
export const memberCountNote = (server: Server) => serverNote(server, 'memberCount');

function readUsername(input: unknown): string {
  const username = (input as {username?: unknown} | null)?.username;
  if (typeof username !== 'string') throw new Refusal('usernameNotAllowed');
  const problem = usernameProblem(username);
  if (problem) throw new Refusal(problem);
  return username;
}

/** Google's own photo address, or none: any other would let a member track who looks at it */
const googlePhoto = (url: string | undefined): string =>
  url && url.length <= 500 && /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(url) ? url : '';

export interface SignedIn {
  uid: string;
  photoUrl?: string;
  /** Google's own number for the account: it stays when the sign-in is deleted and made again, unlike the uid */
  googleId: string;
}

/** identities/{hash}: which member a Google account became. No rule opens it, and it holds neither the number nor an
    email. removeAccount deletes it, which lets the person sign up again. */
const identityOf = (server: Server, googleId: string) =>
  server.firestore.doc('identities/' + createHash('sha256').update(googleId).digest('hex'));

export async function createProfile(
  server: Server,
  {uid, photoUrl, googleId}: SignedIn,
  input: unknown,
  maximumMembers: number,
): Promise<Member> {
  const {firestore} = server;
  if (!googleId) throw badRequest('Sign in with Google');
  const username = readUsername(input);
  const usePhoto = (input as {usePhoto?: unknown}).usePhoto === true;
  const newest = await readNewestWeek(server);
  const member = await firestore.runTransaction(async (transaction) => {
    const [found, counted, identity] = await transaction.getAll(
      firestore.doc('members/' + uid),
      memberCountNote(server),
      identityOf(server, googleId),
    );
    if (found.exists) return found.data() as Member;
    if (identity.exists && identity.data()?.memberId !== uid) throw new Refusal('alreadySignedUp');
    const count = (counted.data() as {count: number} | undefined)?.count ?? 0;
    if (count >= maximumMembers) throw new Refusal('signUpsFull');
    const freed = await refuseTakenName(server, transaction, username, uid);
    const now = server.now();
    const isPlayable = newest?.status === 'open' && now < newest.bettingClosesAt;
    const fresh = isPlayable ? weeklyBankroll(server, newest.id, uid) : null;
    const hasChips = newest && fresh && (await transaction.get(bankrollOf(server, newest.id, uid))).exists;
    const joined: Member = {
      id: uid,
      username,
      photoUrl: usePhoto ? googlePhoto(photoUrl) : '',
      tier: 'bronze',
      joinedAt: now,
    };
    transaction.create(found.ref, joined);
    transaction.set(identity.ref, {memberId: uid});
    for (const name of freed) transaction.delete(name);
    transaction.set(usernameOf(server, username), {memberId: uid, claimedAt: now} satisfies NameHolder);
    transaction.set(counted.ref, {count: count + 1});
    if (fresh && !hasChips) transaction.set(fresh.reference, fresh.bankroll).set(fresh.entryReference, fresh.entry);
    transaction.set(firestore.doc('feed/joined:' + uid), {
      id: 'joined:' + uid,
      kind: 'memberJoined',
      memberId: uid,
      betId: null,
      text: 'joined Sports Hub',
      at: now,
      reactions: {},
    });
    return joined;
  });
  // the Realtime Database's rules cannot see Firestore; set again on a retry
  await server.realtime.ref('members/' + uid).set(true);
  return member;
}

export async function changeUsername(server: Server, memberId: string, input: unknown): Promise<Member> {
  const {firestore} = server;
  const username = readUsername(input);
  const note = serverNote(server, 'username-' + memberId);
  return firestore.runTransaction(async (transaction) => {
    const [found, changed] = await transaction.getAll(firestore.doc('members/' + memberId), note);
    if (!found.exists) throw new Refusal('notAMember');
    const member = found.data() as Member;
    if (member.username === username) return member;
    const now = server.now();
    const changedAt = (changed.data() as {changedAt: number} | undefined)?.changedAt ?? 0;
    if (now - changedAt < NAME_CHANGE_INTERVAL)
      throw new Refusal('usernameChangedRecently', {retryAt: changedAt + NAME_CHANGE_INTERVAL});
    const freed = await refuseTakenName(server, transaction, username, memberId);
    for (const name of freed) transaction.delete(name);
    const claimed = usernameOf(server, username);
    const old = usernameOf(server, member.username);
    if (old.path !== claimed.path) transaction.set(old, {freeAt: now + NAME_KEPT_FOR}, {merge: true});
    transaction.set(claimed, {memberId, claimedAt: now} satisfies NameHolder);
    transaction.set(note, {changedAt: now});
    transaction.update(found.ref, {username});
    return {...member, username};
  });
}
