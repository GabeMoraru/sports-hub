/* Weekly rivals: neighbors in the standings, never the same rival two weeks running unless the club is too small. */
import type {Rivalry, WeekResult} from './types.ts';

/** who each member faces. Pairs face each other; in an odd club the last three form a ring (A-B, B-C, C-A). */
export type RivalPairs = Map<string, string>;

/**
 * `ranked`: member ids, best first. `lastWeek`: last week's result of this function. Pairs the top member with the
 * nearest one allowed, then the rest the same way, backing up when that strands someone.
 */
export function pairRivals(ranked: readonly string[], lastWeek: ReadonlyMap<string, string> = new Map()): RivalPairs {
  if (ranked.length < 2) return new Map();
  const isRepeat = (a: string, b: string) => lastWeek.get(a) === b || lastWeek.get(b) === a;
  const pairAll = (left: readonly string[], canRepeat: boolean): [string, string][] | null => {
    if (left.length === 0) return [];
    if (left.length === 3) {
      const [a, b, c] = left;
      const rings: [string, string][][] = [
        [
          [a, b],
          [b, c],
          [c, a],
        ],
        [
          [a, c],
          [c, b],
          [b, a],
        ],
      ];
      // around the other way, everyone still faces someone new
      return rings.find((ring) => canRepeat || ring.every(([from, to]) => lastWeek.get(from) !== to)) ?? null;
    }
    const [first, ...others] = left;
    for (const rival of others) {
      if (!canRepeat && isRepeat(first, rival)) continue;
      const rest = pairAll(
        others.filter((other) => other !== rival),
        canRepeat,
      );
      if (rest) return [[first, rival], [rival, first], ...rest];
    }
    return null;
  };
  return new Map(pairAll(ranked, false) ?? pairAll(ranked, true) ?? []);
}

/** the head-to-head record against a rival over every week both of them counted */
export function rivalryRecord(
  weekId: string,
  memberId: string,
  rivalId: string,
  results: readonly WeekResult[],
): Rivalry {
  const rivalResults = new Map(results.filter((r) => r.memberId === rivalId).map((r) => [r.weekId, r]));
  let allTimeWins = 0;
  let allTimeLosses = 0;
  for (const mine of results) {
    const theirs = mine.memberId === memberId ? rivalResults.get(mine.weekId) : undefined;
    if (!theirs || !mine.isCounted || !theirs.isCounted) continue;
    if (mine.profit > theirs.profit) allTimeWins++;
    if (mine.profit < theirs.profit) allTimeLosses++;
  }
  return {weekId, memberId, rivalId, allTimeWins, allTimeLosses};
}
