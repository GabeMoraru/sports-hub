/* My place at a game's rail, for the game screen (docs/architecture.md, "The rail"): who else is there now, and what
   they throw. Called while a component is made; it holds only while that component is up and the page is in front. */
import {throwsBetween, type RailEntry, type RailThrow} from '../model/rail.ts';
import type {Reaction} from '../model/types.ts';
import {serverNow} from './clock.svelte.ts';
import {hub, loadedSource, memberById} from './hub.svelte.ts';
import type {RailPlace} from './hubSource.ts';

/** `onthrows`: what the others have just thrown */
export function standAtRail(gameId: string, onthrows: (thrown: RailThrow[]) => void) {
  let rail = $state.raw<RailEntry[] | null>(null);
  /** in the order they came, so that a throw moves nobody */
  let arrived: string[] = [];
  let place: RailPlace | null = null;

  function stand(): () => void {
    let hasLeft = false;
    loadedSource()
      .then((source) => {
        if (hasLeft) return;
        place = source.joinRail(gameId, (entries) => {
          if (hasLeft) return;
          const others = entries.filter(({memberId}) => memberId !== hub.memberId && memberById(memberId));
          const thrown = throwsBetween(rail, others, serverNow());
          arrived = [
            ...arrived.filter((id) => others.some(({memberId}) => memberId === id)),
            ...others.map(({memberId}) => memberId).filter((id) => !arrived.includes(id)),
          ];
          rail = others.sort((a, b) => arrived.indexOf(a.memberId) - arrived.indexOf(b.memberId));
          if (thrown.length) onthrows(thrown);
        });
      })
      .catch((error: unknown) => console.warn('Could not join the rail', error));
    return () => {
      hasLeft = true;
      place?.leave();
      place = rail = null;
    };
  }
  $effect(() => {
    let leave = () => {};
    const follow = () => {
      leave();
      leave = document.hidden ? () => {} : stand();
    };
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      leave();
    };
  });
  return {
    /** the others' member ids, first come first; null while it is not known */
    get others() {
      return rail && rail.map(({memberId}) => memberId);
    },
    throwSlip: async (reaction: Reaction) => place?.throwSlip(reaction),
  };
}
