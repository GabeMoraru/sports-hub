/* A reaction to a feed item: one per member, changed or taken back. */
import type {FeedItem, Reaction} from '../../../src/model/types.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {isDocumentId, type Server} from '../server.ts';

const REACTIONS: readonly Reaction[] = ['fire', 'laugh', 'skull', 'respect'];

export async function react(server: Server, memberId: string, input: unknown): Promise<void> {
  const {feedItemId, reaction = null} = (input ?? {}) as {feedItemId?: unknown; reaction?: unknown};
  if (!isDocumentId(feedItemId)) throw badRequest('feedItemId is missing');
  if (reaction !== null && !REACTIONS.includes(reaction as Reaction)) throw badRequest('No such reaction');
  const {firestore} = server;
  await firestore.runTransaction(async (transaction) => {
    const [found, member] = await transaction.getAll(
      firestore.doc('feed/' + feedItemId),
      firestore.doc('members/' + memberId),
    );
    if (!member.exists) throw new Refusal('notAMember');
    if (!found.exists) throw badRequest('No such feed item');
    const before = (found.data() as FeedItem).reactions;
    const reactions: FeedItem['reactions'] = {};
    for (const one of REACTIONS) {
      const others = (before[one] ?? []).filter((id) => id !== memberId);
      const members = one === reaction ? [...others, memberId] : others;
      if (members.length) reactions[one] = members;
    }
    transaction.update(found.ref, {reactions});
  });
}
