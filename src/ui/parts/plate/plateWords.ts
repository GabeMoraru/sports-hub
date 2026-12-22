/* What is said about the Plate, in one place. */
import type {PlateRow} from '../../../model/plate.ts';
import {ordinal} from '../figures.ts';

export const PLATE_RULE = 'The best record over the playoff weeks wins it.';
/** for someone who has never heard of it */
export const WHO_PLAYS = 'Everyone but the two finalists plays for it.';
export const HOW_IT_COUNTS = 'Everyone but the two finalists plays for it, and weeks played in the bracket count too.';

const placed = (rows: readonly PlateRow[]) => rows.filter(({place}) => place !== null).length;
/** "2nd of 14 for the Plate"; '' without a place */
export function myPlaceWords(rows: readonly PlateRow[], memberId: string | null): string {
  const mine = rows.find((row) => row.memberId === memberId);
  return mine?.place ? `You’re ${ordinal(mine.place)} of ${placed(rows)}` : '';
}
