/* The turnover's timing, in seconds from the start of each beat. Shared by the table of slips (scenes/turnover.ts) and the
   words beside it, which must not load three.js to know it. All five beats together stay under 30. */
import type {TurnoverBeat} from '../../../model/turnover.ts';

/** the stacks land face down, lie there for a breath with their corners lifting, then turn */
export const HUSH_AT = 0.85;
export const TURN_AT = 1.65;
/** how long the wave takes from one corner of the table to the other, one slip to turn, the next in its stack to follow */
export const WAVE_SECONDS = 1.1;
export const TURN_SECONDS = 0.62;
export const NEXT_IN_STACK_SECONDS = 0.07;

/** as many All Ins as are laid down one by one, the biggest last */
export const MOST_BIG_SLIPS = 3;
export const allInLandsAt = (index: number) => 0.75 + index * 0.6;

/** last place first; the one at the top is waited for */
const FIRST_PLACE_WAIT = 0.6;
export function placeLandsAt(place: number, of: number): number {
  const fromLast = of - 1 - place;
  const apart = Math.min(0.42, 3.2 / Math.max(1, of - 1));
  return 0.7 + fromLast * apart + (place === 0 && of > 1 ? FIRST_PLACE_WAIT : 0);
}

const READING_SECONDS = 3.7;
/** when the picture stands and its words may come, and when the next beat follows */
export function beatTiming(beat: TurnoverBeat): {toldAt: number; endsAt: number} {
  const toldAt = {
    turn: () => TURN_AT + WAVE_SECONDS,
    shared: () => 1.1,
    split: () => 1.3,
    allIns: () => allInLandsAt(beat.kind === 'allIns' ? Math.min(MOST_BIG_SLIPS, beat.allIns.length) - 1 : 0) + 0.3,
    places: () => (beat.kind === 'places' ? placeLandsAt(0, beat.places.length) : 0) + 0.3,
  }[beat.kind]();
  return {toldAt, endsAt: toldAt + READING_SECONDS};
}
