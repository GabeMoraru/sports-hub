/* The newest daily card I have watched being read (dailyCard.svelte.ts). Apart from the rest, which loads after the first
   screen, because what follows the account has to be there when the account's copy arrives: main.ts imports it. */
import {persisted} from '../kit/persisted.svelte.ts';

export const lastRead = persisted('cardRead', 1, (saved) => {
  const {cardId} = (saved ?? {}) as {cardId?: unknown};
  return {cardId: typeof cardId === 'string' ? cardId : ''};
});
