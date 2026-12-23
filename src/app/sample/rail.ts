/* The sample's others at the rail: a crowd at the Bills and the Chiefs, who throw most when somebody scores, and nobody
   at any other game. A table of more than twelve is there to the last member. */
import {afterPaced} from '../../kit/pace.svelte.ts';
import {REACTIONS} from '../../model/labels.ts';
import type {RailEntry} from '../../model/rail.ts';
import type {Game, Member, Reaction} from '../../model/types.ts';
import type {RailPlace} from '../hubSource.ts';
import {ME} from './people.ts';
import {seededRandom} from './random.ts';

const CROWDED_GAME = 'nfl-buf-kc';
const BEAT_MS = 1400;
const USUAL_CROWD = 5;

export function joinSampleRail(
  gameId: string,
  next: (rail: RailEntry[]) => void,
  {members, gameOf}: {members: readonly Member[]; gameOf: () => Game | undefined},
): RailPlace {
  // dice of its own: the season's fall the same with or without anyone at the rail
  const random = seededRandom(11);
  const others = members.filter(({id}) => id !== ME).map(({id}) => id);
  const crowd = gameId !== CROWDED_GAME ? [] : others.length > 11 ? others : others.slice(0, USUAL_CROWD);
  const rail = new Map<string, RailEntry>();
  const put = (memberId: string, reaction: Reaction | null) => rail.set(memberId, {memberId, at: Date.now(), reaction});
  const tell = () => next([...rail.values()]);
  const points = () => (gameOf()?.homeScore ?? 0) + (gameOf()?.awayScore ?? 0);
  let counted = points();
  let cancel = () => {};
  let hasLeft = false;
  const beat = () => {
    const isScore = points() !== counted;
    counted = points();
    for (const memberId of crowd) {
      if (isScore ? random.chance(0.7) : random.chance(0.5 / crowd.length)) put(memberId, random.pick(REACTIONS));
      // now and then somebody goes to look at another game, or comes back
      else if (random.chance(0.02)) void (rail.has(memberId) ? rail.delete(memberId) : put(memberId, null));
    }
    tell();
    cancel = afterPaced(BEAT_MS, beat);
  };
  crowd.forEach((memberId) => put(memberId, null));
  put(ME, null);
  queueMicrotask(() => !hasLeft && tell());
  cancel = afterPaced(BEAT_MS, beat);
  return {
    async throwSlip(reaction) {
      put(ME, reaction);
      tell();
    },
    leave() {
      hasLeft = true;
      cancel();
    },
  };
}
