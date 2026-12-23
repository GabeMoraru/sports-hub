/* A tap on today's card. The server's clock decides whether it still counts. */
import type {DailyCard} from '../../../src/model/dailyCard.ts';
import {isPickOpen} from '../../../src/model/dailyCardRules.ts';
import type {Game} from '../../../src/model/types.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {isGameId, type Server} from '../server.ts';

/** Takes a side, or changes it. The card is read in the same transaction that revealing its picks writes it in
    (followCards.ts), so a pick is either among those shown or refused. */
export async function pickCardSide(server: Server, memberId: string, input: unknown): Promise<void> {
  const {cardId, gameId, side} = (input ?? {}) as {cardId?: unknown; gameId?: unknown; side?: unknown};
  if (typeof cardId !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(cardId)) throw badRequest('cardId is missing');
  if (!isGameId(gameId)) throw badRequest('gameId is missing');
  if (side !== 'home' && side !== 'away') throw badRequest('side is home or away');
  const {firestore} = server;
  await firestore.runTransaction(async (transaction) => {
    const [cardFound, gameFound, member] = await transaction.getAll(
      firestore.doc('cards/' + cardId),
      firestore.doc('games/' + gameId),
      firestore.doc('members/' + memberId),
    );
    if (!member.exists) throw new Refusal('notAMember');
    const card = cardFound.data() as DailyCard | undefined;
    const cardGame = card?.games.find((one) => one.gameId === gameId);
    if (!card || !cardGame) throw badRequest('That game is not on the card');
    const game = (gameFound.data() as Game | undefined) ?? {state: 'scheduled', startsAt: cardGame.startsAt};
    if (cardGame.result !== 'open' || !isPickOpen(cardGame, game, server.now())) throw new Refusal('pickLocked');
    const reference = firestore.doc(`weeks/${card.weekId}/cardPicks/${memberId}`);
    transaction.set(reference, {memberId, sides: {[gameId]: side}}, {merge: true});
  });
}
