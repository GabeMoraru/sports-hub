/* Today's card on this phone: my sides, shown the moment they are tapped, and the card that waits to be read. A card is
   graded in the open: its games' scores are never hidden here, and it says nothing about a bet, so it does not wait for
   the results of bets (unseenResults.svelte.ts). */
import {isCardOver, isDecided, sideTakenBy, type CardGame, type CardSide, type DailyCard} from '../model/dailyCard.ts';
import {lastRead} from './cardRead.svelte.ts';
import {serverNow} from './clock.svelte.ts';
import {gameById, hub, loadedSource} from './hub.svelte.ts';
import {callMessage} from './messages.ts';

/** by game: the side just tapped, until the server's copy says the same or the server refuses */
export const pendingSides: Record<string, CardSide> = $state({});
/** by game: why the last tap did not count */
export const pickProblems: Record<string, string> = $state({});

/** my side of a game, picked or still on its way */
export const sideOn = (game: CardGame): CardSide | null =>
  game.takers
    ? sideTakenBy(game, hub.memberId ?? '')
    : (pendingSides[game.gameId] ?? hub.cardPicks[game.gameId] ?? null);

/** the card on offer, by the time `now`; null: there is none today */
export const todaysCard = (now = serverNow()): DailyCard | null => hub.cards?.find(({endsAt}) => endsAt > now) ?? null;
/** the newest card that is over, with a pick of mine that counted, and that I have not watched being read */
export const unreadCard = (): DailyCard | null =>
  hub.cards?.find(
    (card) =>
      isCardOver(card) &&
      card.id > lastRead.value.cardId &&
      card.games.some((game) => isDecided(game) && sideOn(game) !== null),
  ) ?? null;
export const markCardRead = (cardId: string) => {
  if (cardId > lastRead.value.cardId) lastRead.value = {cardId};
};

/** may I still pick? The server has the last word */
export function isOpenForPicks({gameId, takers, result, startsAt}: CardGame, now: number): boolean {
  const state = gameById(gameId)?.state ?? 'scheduled';
  return !takers && result === 'open' && state === 'scheduled' && startsAt > now;
}

/** by game: taps on their way */
const sending: Record<string, {count: number; last: Promise<void>}> = $state({});
$effect.root(() => {
  $effect(() => {
    // the server's copy has caught up: from here on it speaks, also for a change made on another device
    for (const [gameId, side] of Object.entries(pendingSides))
      if (hub.cardPicks[gameId] === side && !sending[gameId]?.count) delete pendingSides[gameId];
  });
});

/** Shows at once. Taps on one game go out one after another, and only the last one's answer is told. */
export function pickSide(card: DailyCard, gameId: string, side: CardSide): Promise<void> {
  const before = sending[gameId];
  const send = async () => {
    try {
      // a later tap may have changed it already
      if (pendingSides[gameId] === side) await (await loadedSource()).pickCardSide(card.id, gameId, side);
    } catch (error) {
      if (pendingSides[gameId] === side) {
        pickProblems[gameId] = callMessage(error);
        delete pendingSides[gameId];
      }
    } finally {
      sending[gameId].count--;
    }
  };
  pendingSides[gameId] = side;
  delete pickProblems[gameId];
  const last = (before?.last ?? Promise.resolve()).then(send);
  sending[gameId] = {count: (before?.count ?? 0) + 1, last};
  return last;
}
