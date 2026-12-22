/* Reading a playoff bracket: seeds, the round being played, who leads it, and the bracket if the season ended today.
   season.ts makes and plays it. */
import {createBracket, playRound} from './season.ts';
import type {WeekRow} from './table.ts';
import type {PlayoffMatch, Standing} from './types.ts';

/** the seeds, best first, read off the first round's places */
export function seedsOf(bracket: readonly PlayoffMatch[]): string[] {
  const firstRound = bracket.filter((match) => match.round === 1);
  if (!firstRound.length) return [];
  const places = createBracket(
    '',
    Array.from({length: firstRound.length * 2}, (_, index) => String(index)),
  );
  const seeds: string[] = [];
  firstRound.forEach((match, index) => {
    seeds[Number(places[index].higherSeedId)] = match.higherSeedId ?? '';
    seeds[Number(places[index].lowerSeedId)] = match.lowerSeedId ?? '';
  });
  return seeds;
}

export const roundsOf = (bracket: readonly PlayoffMatch[]) => Math.max(0, ...bracket.map((match) => match.round));

/** the round being played: the first with both players and no winner. Null before the playoffs and after the final. */
export function liveRound(bracket: readonly PlayoffMatch[]): number | null {
  return (
    bracket.find((match) => match.higherSeedId !== null && match.lowerSeedId !== null && match.winnerId === null)
      ?.round ?? null
  );
}

/** who would play whom if the season ended today; empty when nobody is in playoff position yet */
export function projectedBracket(standings: readonly Standing[]): PlayoffMatch[] {
  const seeds = standings.filter((row) => row.isInPlayoffPosition).map((row) => row.memberId);
  return seeds.length ? createBracket('projected', seeds) : [];
}

/** The live round as it stands: each match with its profits so far and, as its winner, whoever leads: nobody
    until both profits are known. By the same rule that will decide it. Only once bankrolls are public. */
export function roundAsItStands(bracket: readonly PlayoffMatch[], rows: readonly WeekRow[]): PlayoffMatch[] {
  const round = liveRound(bracket);
  if (round === null) return [];
  const known = rows.filter((row) => row.profit !== null);
  const isKnown = (memberId: string | null) => known.some((row) => row.memberId === memberId);
  const results = known.map((row) => ({
    memberId: row.memberId,
    weekId: '',
    profit: row.profit!,
    settledBets: 0,
    isCounted: row.canCount,
    wins: 0,
    losses: 0,
    ties: 0,
  }));
  return playRound(bracket, seedsOf(bracket), round, results)
    .filter((match) => match.round === round)
    .map((match) => (isKnown(match.higherSeedId) && isKnown(match.lowerSeedId) ? match : {...match, winnerId: null}));
}

export const isInMatch = (match: PlayoffMatch, memberId: string | null) =>
  memberId !== null && (match.higherSeedId === memberId || match.lowerSeedId === memberId);

/** the matches a member has played or is playing, first round first */
export const pathOf = (bracket: readonly PlayoffMatch[], memberId: string | null) =>
  bracket.filter((match) => isInMatch(match, memberId));

/** the match a match's winner goes on to; null after the final */
export function nextMatch(bracket: readonly PlayoffMatch[], match: PlayoffMatch): PlayoffMatch | null {
  const index = bracket.filter((one) => one.round === match.round).indexOf(match);
  return bracket.filter((one) => one.round === match.round + 1)[Math.floor(index / 2)] ?? null;
}
