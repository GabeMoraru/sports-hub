/* Why someone likes a pick they share: one of these, in a bettor's words, or nothing. Never free text: nobody has to
   moderate a list of five. */
import type {PickReason} from './types.ts';

export const PICK_REASON_WORDS: Record<PickReason, string> = {
  gutFeel: 'Gut feel',
  didTheMath: 'Did the math',
  myTeam: 'My team',
  longShot: 'Longshot',
  fadingThePublic: 'Fading the public',
};
export const PICK_REASONS = Object.keys(PICK_REASON_WORDS) as PickReason[];
export const isPickReason = (value: unknown): value is PickReason => PICK_REASONS.includes(value as PickReason);
