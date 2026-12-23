/* The rail in words: who is there, and what was thrown. */
import {REACTION_NAMES} from '../../../model/labels.ts';
import type {RailThrow} from '../../../model/rail.ts';

/** what a screen reader hears of a few seconds at the rail: one sentence, however many were thrown */
export function thrownWords(thrown: readonly RailThrow[], nameOf: (memberId: string) => string): string {
  if (!thrown.length) return '';
  if (thrown.length === 1) return `${nameOf(thrown[0].memberId)} threw ${REACTION_NAMES[thrown[0].reaction]}`;
  const counts = Map.groupBy(thrown, ({reaction}) => reaction);
  const each = [...counts].map(([reaction, {length}]) => `${length} ${REACTION_NAMES[reaction]}`);
  return `${thrown.length} slips thrown: ${each.join(', ')}`;
}
