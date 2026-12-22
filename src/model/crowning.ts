/* The end of a season, told from what is kept of it: how the champion got there, which bet decided the final, and how far
   everybody else came. It reads the bracket season.ts played; it decides nothing. */
import {pathOf, roundsOf, seedsOf} from './bracket.ts';
import {profitOfKept, type KeptBet, type MemberHistory} from './honours.ts';
import {championOf, REGULAR_WEEKS} from './season.ts';
import type {PlayoffMatch, Standing} from './types.ts';

export interface RunStep {
  matchId: string;
  round: number;
  rivalId: string;
  rivalSeed: number;
  profit: number;
  rivalProfit: number;
  isWon: boolean;
}

/** the matches a member has finished, first round first */
export function runOf(bracket: readonly PlayoffMatch[], memberId: string): RunStep[] {
  const seeds = seedsOf(bracket);
  return pathOf(bracket, memberId).flatMap((match): RunStep[] => {
    const isHigher = match.higherSeedId === memberId;
    const rivalId = isHigher ? match.lowerSeedId : match.higherSeedId;
    if (match.winnerId === null || rivalId === null) return [];
    const [higher, lower] = [match.higherSeedProfit ?? 0, match.lowerSeedProfit ?? 0];
    return [
      {
        matchId: match.id,
        round: match.round,
        rivalId,
        rivalSeed: seeds.indexOf(rivalId) + 1,
        profit: isHigher ? higher : lower,
        rivalProfit: isHigher ? lower : higher,
        isWon: match.winnerId === memberId,
      },
    ];
  });
}

/** null: not one of the seeds */
export const seedOf = (bracket: readonly PlayoffMatch[], memberId: string) =>
  seedsOf(bracket).indexOf(memberId) + 1 || null;

export interface DecidingBet {
  bet: KeptBet;
  /** had it lost, the final would have gone the other way */
  isDecisive: boolean;
}
/** The champion's biggest win of the final's week. Lost, it would have taken its whole payout out of their profit; that
    decides nothing against a rival whose own week did not count. */
export function decidingBet(
  kept: readonly KeptBet[],
  final: Pick<RunStep, 'profit' | 'rivalProfit'>,
  isRivalCounted: boolean,
): DecidingBet | null {
  const [bet] = kept.toSorted((a, b) => profitOfKept(b) - profitOfKept(a) || b.placedAt - a.placedAt);
  return bet ? {bet, isDecisive: isRivalCounted && bet.payout > final.profit - final.rivalProfit} : null;
}
/** the week a playoff round was played in */
export const weekOfRound = (history: MemberHistory | null, seasonId: string, round: number) =>
  history?.seasons[seasonId]?.weeks[REGULAR_WEEKS + round] ?? null;

export type Finish =
  | {kind: 'champion'}
  /** lost in `round` of `rounds` */
  | {kind: 'knockedOut'; step: RunStep; rounds: number}
  | {kind: 'missed'; rank: number; members: number; seats: number};

/** how a season ended for a member; null: they were not in it */
export function finishOf(
  bracket: readonly PlayoffMatch[],
  standings: readonly Standing[],
  memberId: string,
): Finish | null {
  if (championOf(bracket) === memberId) return {kind: 'champion'};
  const step = runOf(bracket, memberId).find((one) => !one.isWon);
  if (step) return {kind: 'knockedOut', step, rounds: roundsOf(bracket)};
  const row = standings.find((one) => one.memberId === memberId);
  if (!row || row.wins + row.losses + row.ties === 0) return null;
  return {kind: 'missed', rank: row.rank, members: standings.length, seats: seedsOf(bracket).length};
}

/** "s3" is season 3; null for an id that does not count */
export function seasonNumberOf(seasonId: string): number | null {
  const [, digits] = /^s(\d+)$/.exec(seasonId) ?? [];
  return digits ? Number(digits) : null;
}
/** The season before one. The next opens within moments of a final, so this is where a champion is found. */
export function seasonBefore(seasonId: string): string | null {
  const number = seasonNumberOf(seasonId);
  return number && number > 1 ? `s${number - 1}` : null;
}

/** what the playoffs have just done to a member, told once: a place in them, a round won, or a round lost */
export type PlayoffBeat =
  | {kind: 'qualified'; seed: number; rivalId: string; round: number; rounds: number}
  | {kind: 'wentThrough'; seed: number; won: RunStep; rivalId: string | null; round: number; rounds: number}
  | {kind: 'wentOut'; seed: number; lost: RunStep; roundsWon: number; rounds: number};

/** the last thing that happened to them; null for someone who never was in it, and for the final, which is the crowning's */
export function lastBeat(bracket: readonly PlayoffMatch[], memberId: string): PlayoffBeat | null {
  const seed = seedOf(bracket, memberId);
  if (!seed || championOf(bracket)) return null;
  const rounds = roundsOf(bracket);
  const run = runOf(bracket, memberId);
  const last = run.at(-1);
  if (last && !last.isWon) return {kind: 'wentOut', seed, lost: last, roundsWon: run.length - 1, rounds};
  const next = pathOf(bracket, memberId).find((match) => match.winnerId === null);
  if (!next) return null;
  const rivalId = next.higherSeedId === memberId ? next.lowerSeedId : next.higherSeedId;
  if (last) return {kind: 'wentThrough', seed, won: last, rivalId, round: next.round, rounds};
  return rivalId ? {kind: 'qualified', seed, rivalId, round: next.round, rounds} : null;
}
/** which beat it is, to tell it once */
export const beatId = (beat: PlayoffBeat) =>
  beat.kind === 'qualified' ? beat.kind : `${beat.kind} ${beat.kind === 'wentOut' ? beat.lost.round : beat.won.round}`;
