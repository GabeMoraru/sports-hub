/* The swing: a score carries an open leg across its line while its game is played. What the phone sees is compared with
   what it saw before, one look at a time: only a score that is new can swing a leg, never the first look, a return
   after a gap, or a score taken back and given again. */
import type {LegState} from './progress.ts';

/** after a crossing has been marked, the next one within this is one quiet turn: a close game changes hands often */
export const SWING_REST_MS = 120_000;

export interface LegNow {
  state: LegState;
  /** what has been counted so far: both teams' points, or a prop's own number; null when it is not known */
  counted: number | null;
  /** the numbers are coming in as they happen: not a saved copy, nor one that has stopped */
  isFollowed: boolean;
  at: number;
}

export interface SwingLook {
  /** the side of the line it was last clearly on; null: still level since it was first seen */
  side: 'ahead' | 'behind' | null;
  /** the most counted so far: a score that is taken back and given again does not pass it */
  mostCounted: number;
  /** when a crossing was last marked */
  markedAt: number | null;
}

/** 'across': it would win now, and did not before; 'turn': the other way, or across again too soon to mark */
export type Swing = 'across' | 'turn';

/** `before`: the last look's own answer, null at first */
export function lookForSwing(before: SwingLook | null, now: LegNow): {look: SwingLook | null; swing: Swing | null} {
  const {state, counted, isFollowed, at} = now;
  if (!isFollowed || counted === null || !(state === 'ahead' || state === 'behind' || state === 'level'))
    return {look: null, swing: null};
  const side = state === 'level' ? (before?.side ?? null) : state;
  const look = {
    side,
    mostCounted: Math.max(before?.mostCounted ?? 0, counted),
    markedAt: before?.markedAt ?? null,
  };
  if (!before?.side || side === before.side || counted <= before.mostCounted) return {look, swing: null};
  const isResting = before.markedAt !== null && at - before.markedAt < SWING_REST_MS;
  if (side !== 'ahead' || isResting) return {look, swing: 'turn'};
  return {look: {...look, markedAt: at}, swing: 'across'};
}
