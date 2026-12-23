/* Numbers as every screen writes them: a profit with its sign, a place, a record, a count of something. */
import {LATE_VOIDS_THAT_COUNT} from '../../model/limits.ts';
import {FORFEIT_SHARE} from '../../model/season.ts';

/** what a missed or short week is worth, for someone who has never read a record: "beating 4 in 10 people" */
export const FORFEIT_WORDS = `beating ${FORFEIT_SHARE * 10} in 10 people`;

/** `countingChips` for someone who has never bet */
export const COUNTING_WORDS = 'A bet adds the chips you put on it, or what it would win if that’s less.';

/** for a bet nobody could replace (`countedOn`) */
export const LATE_VOID_WORDS = `A bet voided after betting closes still counts, up to ${LATE_VOIDS_THAT_COUNT} a week.`;

/** a profit with its sign: "+130", "-45", "0" */
export const signed = (chips: number) => (chips > 0 ? '+' : '') + chips.toLocaleString('en-US');

/** "1st", "22nd", "13th" */
export function ordinal(place: number): string {
  const isTeen = place % 100 >= 11 && place % 100 <= 13;
  return place + (isTeen ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th'));
}

/** "41-25", or "41-25-1" with ties */
export const recordWords = ({wins, losses, ties}: {wins: number; losses: number; ties: number}) =>
  [wins, losses, ...(ties ? [ties] : [])].join('-');

/** "1 chip", "1,250 chips" */
export const count = (amount: number, one: string, more = one + 's') =>
  `${amount.toLocaleString('en-US')} ${amount === 1 ? one : more}`;

/** my series with someone, from my side: "You lead 3-2"; '' before we have met */
export function seriesWords({wins, losses, ties}: {wins: number; losses: number; ties: number}): string {
  if (wins + losses + ties === 0) return '';
  const score = recordWords({wins, losses, ties});
  return wins > losses ? `You lead ${score}` : wins < losses ? `You trail ${score}` : `Even at ${score}`;
}
