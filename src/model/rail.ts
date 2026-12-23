/* The rail: who has a game's screen in front of them right now, and the last slip each of them threw
   (docs/architecture.md, "The rail"). */
import {REACTIONS} from './labels.ts';
import type {Reaction} from './types.ts';

export interface RailEntry {
  memberId: string;
  /** the server's time of the last change: when they came, or threw */
  at: number;
  /** null until they throw one */
  reaction: Reaction | null;
}
export interface RailThrow {
  memberId: string;
  reaction: Reaction;
}

/** between two throws of one member. database.rules.json refuses one sooner than 2 seconds; the phone leaves the
    connection some room */
export const THROW_REST_MS = 2500;
/** older than this it is not flying any more: it was thrown while this phone was away */
const FLIES_FOR_MS = 6000;

/** what the database holds at rail/{gameId}; anything that is not an entry is left out */
export function railFrom(stored: unknown): RailEntry[] {
  return Object.entries((stored ?? {}) as Record<string, {at?: unknown; reaction?: unknown} | null>).flatMap(
    ([memberId, entry]) =>
      typeof entry?.at === 'number'
        ? [{memberId, at: entry.at, reaction: REACTIONS.find((one) => one === entry.reaction) ?? null}]
        : [],
  );
}

/** what others have thrown between two looks. `before` null: the first look, where every slip is an old one */
export function throwsBetween(
  before: readonly RailEntry[] | null,
  after: readonly RailEntry[],
  now: number,
): RailThrow[] {
  if (!before) return [];
  const lastAt = new Map(before.map(({memberId, at}) => [memberId, at]));
  return after.flatMap(({memberId, at, reaction}) =>
    reaction && at !== lastAt.get(memberId) && now - at < FLIES_FOR_MS ? [{memberId, reaction}] : [],
  );
}
