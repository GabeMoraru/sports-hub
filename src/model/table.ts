/* What the standings screen shows, worked out from what one member may see: the week as it stands (before and after
   betting closes), how far each member is from the playoff cutoff, and what one more week can still change. */
import {countingChips, isUnsettled, WEEKLY_BANKROLL} from './limits.ts';
import {isCountedWeek, playoffSize, playWeek} from './season.ts';
import type {WeekSummary} from './settlement.ts';
import type {Standing, WeekResult} from './types.ts';
import type {PublicBet} from './visibility.ts';

/**
 * A week's profit so far. Chips riding on a bet that is not settled are neither won nor lost, so they count as still
 * there: every screen says this number, and every order goes by it. With nothing riding it is the final profit.
 */
export const profitAsItStands = ({chips, riding}: {chips: number; riding: number}) => chips + riding - WEEKLY_BANKROLL;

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
  /** chips on bets still running; null while any of those stakes is hidden or not loaded */
  riding: number | null;
  /** `profitAsItStands`; null while the bankroll or what is riding is not known */
  profit: number | null;
  /** against everyone whose week can count, once bankrolls are public */
  record: Record3 | null;
  /** false once betting has closed on too few bets, or too few chips that count */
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

/**
 * The week's table, best first. While betting is open it goes by bets won less bets lost, among those the viewer may
 * see; once it closes, by profit as it stands.
 */
export function weekTable({weekId, memberIds, bets, bankrolls, isClosed}: WeekInputs): WeekRow[] {
  const rows = memberIds.map((memberId): WeekRow => {
    const own = (bets ?? []).filter((bet) => bet.memberId === memberId && bet.weekId === weekId && !bet.isPractice);
    const count = (status: PublicBet['status']) => own.filter((bet) => bet.status === status).length;
    const running = own.filter(isUnsettled);
    const stakesOf = (some: readonly PublicBet[]) => some.reduce((sum, bet) => sum + (bet.stake ?? 0), 0);
    const countingOf = (some: readonly PublicBet[]) =>
      some.reduce((sum, {stake, legs}) => sum + countingChips({stake: stake ?? 0, legs}), 0);
    const [won, lost, pushed] = [count('won'), count('lost'), count('push')];
    // what is still running will have settled by Tuesday
    const standing = own.filter((bet) => ['won', 'lost', 'push', 'open'].includes(bet.status));
    const chips = bankrolls[memberId] ?? null;
    const riding = bets && running.every((bet) => bet.stake !== null) ? stakesOf(running) : null;
    const isUnknown = !bets || own.some((bet) => bet.stake === null);
    return {
      memberId,
      place: null,
      isTied: false,
      won,
      lost,
      pushed,
      open: running.length,
      chips,
      riding,
      profit: chips === null || riding === null ? null : profitAsItStands({chips, riding}),
      record: null,
      canCount:
        !isClosed || isUnknown || isCountedWeek({settledBets: standing.length, countingChips: countingOf(standing)}),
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
  const known = rows.filter((row) => row.profit !== null);
  const summaries = known.map((row): WeekSummary => {
    const settledBets = row.won + row.lost + row.pushed + row.open;
    // the model asks how many bets and chips; canCount already answered
    const enough = row.canCount ? {settledBets: Infinity, countingChips: Infinity} : {settledBets, countingChips: 0};
    return {memberId: row.memberId, profit: row.profit!, ...enough};
  });
  const results = new Map(playWeek(weekId, summaries).map((result) => [result.memberId, result]));
  for (const row of known) {
    const {wins, losses, ties} = results.get(row.memberId)!;
    row.record = {wins, losses, ties};
  }
  const ranked = known.filter((row) => row.canCount).sort((a, b) => b.profit! - a.profit!);
  givePlaces(ranked, (a, b) => a.profit === b.profit);
  const short = known.filter((row) => !row.canCount).sort((a, b) => b.profit! - a.profit!);
  return [...ranked, ...short, ...rows.filter((row) => row.profit === null)];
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
