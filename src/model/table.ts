/* What the standings screen shows, worked out from what one member may see: the week as it stands (before and after
   betting closes), how far each member is from the playoff line, and what one more week can still change. */
import {WEEKLY_BANKROLL, isUnsettled} from './limits.ts';
import {isCountedWeek, playoffSize, playWeek} from './season.ts';
import type {WeekSummary} from './settlement.ts';
import type {Standing, WeekResult} from './types.ts';
import type {PublicBet} from './visibility.ts';

type Record3 = Pick<WeekResult, 'wins' | 'losses' | 'ties'>;

export interface WeekRow {
  memberId: string;
  /** null while nothing places them: nothing settled yet, or a week that cannot count */
  place: number | null;
  isTied: boolean;
  /** the bets that may be seen: settled ones, and how many are still running */
  won: number;
  lost: number;
  pushed: number;
  open: number;
  /** the week's bankroll left; null while hidden or not loaded */
  chips: number | null;
  /** chips on bets still running, once stakes are public */
  riding: number | null;
  /** against everyone whose week can count, once bankrolls are public */
  record: Record3 | null;
  /** false once betting has closed on too few bets, or too few chips on them */
  canCount: boolean;
}

export interface WeekInputs {
  weekId: string;
  /** in season order, which breaks ties in how rows are listed (never their place) */
  memberIds: readonly string[];
  /** every bet the viewer may see, theirs included; null while loading */
  bets: readonly PublicBet[] | null;
  bankrolls: Readonly<Record<string, number>>;
  /** betting has closed, so stakes and bankrolls are public */
  isClosed: boolean;
}

/** places 1, 2, 2, 4 for rows sorted best first; `isLevel` says when two share one */
function givePlaces(rows: WeekRow[], isLevel: (a: WeekRow, b: WeekRow) => boolean) {
  rows.forEach((row, index) => {
    const above = rows[index - 1];
    const isLevelWithAbove = !!above && isLevel(above, row);
    row.place = isLevelWithAbove ? above.place : index + 1;
    if (isLevelWithAbove) row.isTied = above.isTied = true;
  });
}

/** The settled bets of a member's week, for the two conditions that make it count. */
export function progressOfWeek(bets: readonly PublicBet[], memberId: string, weekId: string) {
  const settled = bets.filter(
    (bet) =>
      bet.memberId === memberId &&
      bet.weekId === weekId &&
      !bet.isPractice &&
      ['won', 'lost', 'push'].includes(bet.status),
  );
  const progress = {settledBets: settled.length, settledChips: settled.reduce((sum, bet) => sum + (bet.stake ?? 0), 0)};
  return {...progress, isCounted: isCountedWeek(progress)};
}

/**
 * The week's table, best first. While betting is open it goes by bets won less bets lost, among those the viewer may
 * see; once it closes, by chips left, exactly as the week will be scored if nothing still running comes in.
 */
export function weekTable({weekId, memberIds, bets, bankrolls, isClosed}: WeekInputs): WeekRow[] {
  const rows = memberIds.map((memberId): WeekRow => {
    const own = (bets ?? []).filter((bet) => bet.memberId === memberId && bet.weekId === weekId && !bet.isPractice);
    const count = (status: PublicBet['status']) => own.filter((bet) => bet.status === status).length;
    const running = own.filter(isUnsettled);
    const stakesOf = (some: readonly PublicBet[]) => some.reduce((sum, bet) => sum + (bet.stake ?? 0), 0);
    const [won, lost, pushed] = [count('won'), count('lost'), count('push')];
    // what is still running will have settled by Tuesday
    const standing = own.filter((bet) => ['won', 'lost', 'push', 'open'].includes(bet.status));
    const isUnknown = !bets || own.some((bet) => bet.stake === null);
    return {
      memberId,
      place: null,
      isTied: false,
      won,
      lost,
      pushed,
      open: running.length,
      chips: bankrolls[memberId] ?? null,
      riding: isClosed ? stakesOf(running) : null,
      record: null,
      canCount:
        !isClosed || isUnknown || isCountedWeek({settledBets: standing.length, settledChips: stakesOf(standing)}),
    };
  });
  return isClosed ? closedWeek(weekId, rows) : openWeek(rows);
}

function openWeek(rows: WeekRow[]): WeekRow[] {
  const net = (row: WeekRow) => row.won - row.lost;
  rows.sort((a, b) => net(b) - net(a) || b.won - a.won);
  // with nothing settled nobody is ahead of anybody
  if (rows.some((row) => row.won || row.lost)) givePlaces(rows, (a, b) => net(a) === net(b) && a.won === b.won);
  return rows;
}

function closedWeek(weekId: string, rows: WeekRow[]): WeekRow[] {
  const known = rows.filter((row) => row.chips !== null);
  const summaries = known.map((row): WeekSummary => {
    const settledBets = row.won + row.lost + row.pushed + row.open;
    // the model asks how many bets and chips; canCount already answered
    const enough = row.canCount ? {settledBets: Infinity, settledChips: Infinity} : {settledBets, settledChips: 0};
    return {memberId: row.memberId, profit: row.chips! - WEEKLY_BANKROLL, ...enough};
  });
  const results = new Map(playWeek(weekId, summaries).map((result) => [result.memberId, result]));
  for (const row of known) {
    const {wins, losses, ties} = results.get(row.memberId)!;
    row.record = {wins, losses, ties};
  }
  const ranked = known.filter((row) => row.canCount).sort((a, b) => b.chips! - a.chips!);
  givePlaces(ranked, (a, b) => a.chips === b.chips);
  const short = known.filter((row) => !row.canCount).sort((a, b) => b.chips! - a.chips!);
  return [...ranked, ...short, ...rows.filter((row) => row.chips === null)];
}

// ---- the season

/**
 * How many games `a` is ahead of `b`: the gap in what the ranking goes by, in games of a week with everyone in it. So it
 * always agrees with the places, however many played each week.
 */
export const gamesAhead = (a: Standing, b: Standing, members: number) =>
  Math.round((a.weekShares - b.weekShares) * (members - 1) * 2) / 2;

export interface SeasonRow extends Standing {
  /** games clear of the first member out (above the line) or behind the last one in (below it, negative); null before
      a week is final, or when everyone is in */
  gamesFromLine: number | null;
  /** ranked high enough, but can no longer reach four counted weeks */
  isShortOfWeeks: boolean;
}
export interface SeasonTable {
  rows: SeasonRow[];
  /** how many make the playoffs */
  seats: number;
  /** the line is drawn under this many rows; null when nobody is below it */
  lineAfter: number | null;
  hasStarted: boolean;
}

/** `standings` in rank order, as the server ranked them on the last final week */
export function seasonTable(standings: readonly Standing[]): SeasonTable {
  const hasStarted = standings.some((row) => row.wins + row.losses + row.ties > 0);
  const lastIn = standings.findLastIndex((row) => row.isInPlayoffPosition);
  const inCount = standings.filter((row) => row.isInPlayoffPosition).length;
  const seats = inCount || playoffSize(standings.length);
  const lineAfter = lastIn >= 0 ? lastIn + 1 : seats;
  const firstOut = standings[lineAfter];
  const rows = standings.map((row, index): SeasonRow => {
    const isShortOfWeeks = lastIn >= 0 && index < lastIn && !row.isInPlayoffPosition;
    const other = row.isInPlayoffPosition ? firstOut : standings[lastIn];
    return {
      ...row,
      gamesFromLine: hasStarted && other && !isShortOfWeeks ? gamesAhead(row, other, standings.length) : null,
      isShortOfWeeks,
    };
  });
  return {rows, seats, lineAfter: lineAfter > 0 && lineAfter < standings.length ? lineAfter : null, hasStarted};
}

/**
 * The highest and lowest place one more week can bring: a member beats everyone or loses to everyone, and the others
 * finish that week in the order that suits. No two members can have the same all-play record in a week without a tie,
 * so not everybody within reach can be passed at once.
 */
export function reachOfOneWeek(standings: readonly Standing[], memberId: string): {best: number; worst: number} | null {
  const index = standings.findIndex((row) => row.memberId === memberId);
  if (index < 0 || standings.length < 2) return null;
  const games = standings.length - 1;
  const mine = standings[index].weekShares * games;
  const gap = (won: number) => Math.round(won * 1e6) / 1e6;
  const countPassed = (gaps: number[]) =>
    gaps.sort((a, b) => b - a).reduce((passed, lead) => passed + Number(games - passed >= lead), 0);
  const above = standings.slice(0, index).map((row) => gap(row.weekShares * games - mine));
  const below = standings.slice(index + 1).map((row) => gap(mine - row.weekShares * games));
  return {best: index + 1 - countPassed(above), worst: index + 1 + countPassed(below)};
}
