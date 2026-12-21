/* What the big board says to someone new. Sixteen flaps to a line. */
import {WEEKLY_BANKROLL} from '../../../model/limits.ts';
import type {BoardLine} from './letterBoard.ts';

const BLANK_LINE: BoardLine = {text: ''};
const GROUPS: BoardLine[][] = [
  [{text: 'REAL ODDS'}, {text: 'NO MONEY'}],
  [{text: `${WEEKLY_BANKROLL.toLocaleString('en-US')} CHIPS`}, {text: 'NEW EVERY WEEK'}],
  [{text: 'EVERYONE'}, {text: 'AGAINST EVERYONE'}],
];
export const FEWEST_PITCH_ROWS = GROUPS.flat().length;

/** the pitch in the middle of a board that tall, in its three groups where there is room for the gaps */
export function pitchOn(rows: number): BoardLine[] {
  const hasGaps = rows >= FEWEST_PITCH_ROWS + GROUPS.length - 1;
  const lines = GROUPS.flatMap((group, index) => (hasGaps && index ? [BLANK_LINE, ...group] : group));
  const above = Math.max(0, Math.floor((rows - lines.length) / 2));
  return [...Array.from({length: above}, () => BLANK_LINE), ...lines];
}
