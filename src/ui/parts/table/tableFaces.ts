/* What the table's flaps read, and what they turn through on the way; the words around them. Plain values. */
import {BLANK_FACE, type FlapFace} from '../flapFaces.ts';

const plural = new Intl.PluralRules('en', {type: 'ordinal'});
const SUFFIX: Record<string, string> = {one: 'st', two: 'nd', few: 'rd', other: 'th'};
export const ordinal = (place: number) => place + SUFFIX[plural.select(place)];

/** a true minus sign, and a plus for a gain */
export const signed = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toLocaleString();
export const recordText = ({wins, losses, ties}: {wins: number; losses: number; ties: number}) =>
  `${wins}-${losses}${ties ? '-' + ties : ''}`;
export const count = (amount: number, one: string, more = one + 's') =>
  `${amount.toLocaleString()} ${amount === 1 ? one : more}`;
/** "Mon 8:15 PM" */
export const dayAndTime = (at: number) =>
  new Date(at).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit'});

/** a shared place reads "T3", as on a leaderboard */
export const placeFace = (place: number | null, isTied = false, isPicked = false): FlapFace => ({
  upper: null,
  lower: place === null ? '' : (isTied ? 'T' : '') + place,
  isPicked: isPicked && place !== null,
});
export const chipsFace = (chips: number | null): FlapFace =>
  chips === null ? BLANK_FACE : {upper: null, lower: chips.toLocaleString()};

const MOST_STEPS = 3;
const placeOf = (face: FlapFace) => parseInt(face.lower.replace('T', ''), 10);
/** the places between two, at most three of them */
export function rifflePlaces(from: FlapFace, to: FlapFace): FlapFace[] {
  const [start, end] = [placeOf(from), placeOf(to)];
  if (!start || !end) return [];
  const direction = Math.sign(end - start);
  const steps = Math.min(MOST_STEPS, Math.abs(end - start) - 1);
  return Array.from({length: Math.max(0, steps)}, (_, step) => ({
    ...to,
    lower: String(end - direction * (steps - step)),
  }));
}

/** a bankroll turning over runs through other members' real ones first; how many differs by row, so the board clatters */
export const riffleBankrolls = (bankrolls: readonly number[], index: number) => (from: FlapFace, to: FlapFace) => {
  if (from.lower || !to.lower) return [];
  return Array.from({length: Math.min(bankrolls.length, 6 + (index % 5))}, (_, step) =>
    chipsFace(bankrolls[(index * 3 + step * 5 + 1) % bankrolls.length]),
  );
};
