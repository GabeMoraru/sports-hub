/* Signing up and changing a name. usernames/{lowercase} holds each name, claimed in the same transaction, so two people
   can never share one. */
import type {Member} from '../../../src/model/types.ts';
import {usernameKey, usernameProblem} from '../../../src/model/username.ts';
import {bankrollOf, weeklyBankroll} from '../bets/writeBet.ts';
import {Refusal} from '../refusal.ts';
import {DAY, readNewestWeek, serverNote, type Server} from '../server.ts';

/** how often a member may take another name */
const NAME_CHANGE_INTERVAL = 7 * DAY;

const usernameOf = (server: Server, username: string) => server.firestore.doc('usernames/' + usernameKey(username));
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
}

export async function createProfile(
  server: Server,
  {uid, photoUrl}: SignedIn,
  input: unknown,
  maximumMembers: number,
): Promise<Member> {
  const {firestore} = server;
  const username = readUsername(input);
  const usePhoto = (input as {usePhoto?: unknown}).usePhoto === true;
  const newest = await readNewestWeek(server);
  const member = await firestore.runTransaction(async (transaction) => {
    const [found, claimed, counted] = await transaction.getAll(
      firestore.doc('members/' + uid),
      usernameOf(server, username),
      memberCountNote(server),
    );
    if (found.exists) return found.data() as Member;
    const count = (counted.data() as {count: number} | undefined)?.count ?? 0;
    if (count >= maximumMembers) throw new Refusal('signUpsFull');
    if (claimed.exists) throw new Refusal('usernameTaken');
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
    transaction.create(claimed.ref, {memberId: uid, claimedAt: now});
    transaction.set(counted.ref, {count: count + 1});
    if (fresh && !hasChips)
      transaction.set(fresh.reference, fresh.bankroll).set(fresh.entryReference, fresh.entry);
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
    const [found, claimed, changed] = await transaction.getAll(
      firestore.doc('members/' + memberId),
      usernameOf(server, username),
      note,
    );
    if (!found.exists) throw new Refusal('notAMember');
    const member = found.data() as Member;
    if (member.username === username) return member;
    const now = server.now();
    const changedAt = (changed.data() as {changedAt: number} | undefined)?.changedAt ?? 0;
    if (now - changedAt < NAME_CHANGE_INTERVAL)
      throw new Refusal('usernameChangedRecently', {retryAt: changedAt + NAME_CHANGE_INTERVAL});
    const holder = (claimed.data() as {memberId: string} | undefined)?.memberId;
    if (holder && holder !== memberId) throw new Refusal('usernameTaken');
    const old = usernameOf(server, member.username);
    if (old.path !== claimed.ref.path) transaction.delete(old);
    transaction.set(claimed.ref, {memberId, claimedAt: now});
    transaction.set(note, {changedAt: now});
    transaction.update(found.ref, {username});
    return {...member, username};
  });
}
