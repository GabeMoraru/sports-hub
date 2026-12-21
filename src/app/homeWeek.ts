/* What Home says about the week: how mine is going, who is just ahead and behind, and my playoff match. Read inside
   `$derived`. Profit here is what settled bets made: chips on a bet still running are neither won nor lost. */
import {isBroke, isUnsettled, WEEKLY_BANKROLL} from '../model/limits.ts';
import {championOf, isCountedWeek} from '../model/season.ts';
import {ledgerFor, summarizeWeek} from '../model/settlement.ts';
import type {Bet, FeedItem, PlayoffMatch, Standing} from '../model/types.ts';
import type {PublicBet} from './hubSource.ts';
import {hub, memberById} from './hub.svelte.ts';

export interface MyWeek {
  settledBets: number;
  settledChips: number;
  profit: number;
  isCounted: boolean;
  isBroke: boolean;
}

const myWeekBets = () => (hub.myBets ?? []).filter((bet) => bet.weekId === hub.week?.id);

/** null while it loads */
export function myWeek(): MyWeek | null {
  const {week, memberId} = hub;
  if (!week || !memberId || !hub.myBets) return null;
  const bets = myWeekBets();
  const settled = bets.filter((bet) => !isUnsettled(bet));
  const ledger = settled.flatMap((bet) => ledgerFor(bet, [], 0));
  const summary = summarizeWeek(memberId, week.id, settled, ledger);
  return {...summary, isCounted: isCountedWeek(summary), isBroke: hub.chips !== null && isBroke(hub.chips, bets)};
}

export interface StandingRow {
  memberId: string;
  username: string;
  isMe: boolean;
  /** null: no places yet */
  place: number | null;
  previousPlace: number | null;
  /** the season's record, "41-25" */
  record: string | null;
  /** this week's profit; null: hidden from me until betting closes, or not known */
  profit: number | null;
}

const recordOf = ({wins, losses, ties}: Standing) => [wins, losses, ...(ties ? [ties] : [])].join('-');
const NEIGHBOURS = 1;
/** me with the one ahead and the one behind; at either end, the two nearest */
function around<Row extends {isMe: boolean}>(rows: Row[]): Row[] {
  const mine = rows.findIndex((row) => row.isMe);
  if (mine < 0) return [];
  const size = NEIGHBOURS * 2 + 1;
  const start = Math.max(0, Math.min(mine - NEIGHBOURS, rows.length - size));
  return rows.slice(start, start + size);
}

/** everyone's bets are readable once betting closes, so chips still riding can be added back */
function profitAtClose(memberId: string): number | null {
  const chips = hub.bankrolls[memberId];
  if (chips === undefined) return null;
  const bets: (Bet | PublicBet)[] = memberId === hub.memberId ? myWeekBets() : (hub.otherBets ?? []);
  const riding = bets
    .filter((bet) => bet.memberId === memberId && !bet.isPractice && isUnsettled(bet))
    .reduce((sum, bet) => sum + (bet.stake ?? 0), 0);
  return chips + riding - WEEKLY_BANKROLL;
}

export const isBettingOpen = () => hub.week?.status === 'open';
const isSeasonUnderWay = () => !!hub.standings?.some((one) => one.wins + one.losses + one.ties > 0);

/**
 * Three rows of a standings board. While betting is open: the season's places, with only my week filled in. Once it
 * closes: this week's places, by profit. Before anyone has a result: only me, with no place. Null while loading.
 */
export function standingRows(): StandingRow[] | null {
  const {standings, memberId, members} = hub;
  if (!standings || !memberId || !members) return null;
  const rowOf = (id: string, place: number | null, standing?: Standing): StandingRow => ({
    memberId: id,
    username: memberById(id)?.username ?? 'Someone',
    isMe: id === memberId,
    place,
    previousPlace: null,
    record: standing ? recordOf(standing) : null,
    profit: isBettingOpen() ? (id === memberId ? (myWeek()?.profit ?? null) : null) : profitAtClose(id),
  });
  if (!isBettingOpen() && Object.keys(hub.bankrolls).length > 1) {
    const rows = members.map((member) =>
      rowOf(
        member.id,
        null,
        standings.find((one) => one.memberId === member.id),
      ),
    );
    const placed = rows
      .filter((row) => row.profit !== null)
      .sort((a, b) => b.profit! - a.profit!)
      .map((row, _, all) => ({...row, place: 1 + all.filter((other) => other.profit! > row.profit!).length}));
    return around(placed);
  }
  const ranked = [...standings].sort((a, b) => a.rank - b.rank);
  if (!isSeasonUnderWay() || !ranked.some((one) => one.memberId === memberId)) return [rowOf(memberId, null)];
  return around(ranked.map((one) => ({...rowOf(one.memberId, one.rank, one), previousPlace: one.previousRank})));
}

// ---- playoffs

export interface MyMatch {
  /** "Semifinal" */
  roundName: string;
  /** higher seed first; `memberId` null: still being decided */
  players: {
    memberId: string | null;
    username: string | null;
    seed: number | null;
    isMe: boolean;
    profit: number | null;
  }[];
}
export type MyPlayoffs = {match: MyMatch} | {match: null; headline: string; text: string};

const ROUND_NAMES = ['Final', 'Semifinal', 'Quarterfinal'];
const isMine = (match: PlayoffMatch) => match.higherSeedId === hub.memberId || match.lowerSeedId === hub.memberId;

/** null outside the playoffs, or while the bracket loads */
export function myPlayoffs(): MyPlayoffs | null {
  const {bracket, standings, week, memberId} = hub;
  if (week?.stage !== 'playoffs' || !bracket?.length || !standings) return null;
  const lastRound = Math.max(...bracket.map((match) => match.round));
  const roundName = (match: PlayoffMatch) => ROUND_NAMES[lastRound - match.round] ?? `Round ${match.round}`;
  const seeds = [...standings].filter((one) => one.isInPlayoffPosition).sort((a, b) => a.rank - b.rank);
  const playing = bracket.find((match) => isMine(match) && !match.winnerId);
  if (playing) {
    const player = (id: string | null) => ({
      memberId: id,
      username: id && (memberById(id)?.username ?? 'Someone'),
      seed: id ? seeds.findIndex((one) => one.memberId === id) + 1 || null : null,
      isMe: id === memberId,
      profit: !id ? null : isBettingOpen() ? (id === memberId ? (myWeek()?.profit ?? null) : null) : profitAtClose(id),
    });
    return {
      match: {roundName: roundName(playing), players: [player(playing.higherSeedId), player(playing.lowerSeedId)]},
    };
  }
  if (championOf(bracket) === memberId)
    return {match: null, headline: 'You won the season', text: 'Nobody left to beat until the next one.'};
  const lostIn = bracket.find(isMine);
  const mine = standings.find((one) => one.memberId === memberId);
  return {
    match: null,
    headline: lostIn ? `Out in the ${roundName(lostIn).toLowerCase()}` : 'Out of the playoffs',
    text: `${mine ? `You finished the regular season at number ${mine.rank}. ` : ''}The bracket is still on.`,
  };
}

// ---- the feed

/** the bet a feed item is about, when I may see it */
export const betOfItem = (item: FeedItem): Bet | PublicBet | null =>
  (item.betId && [...(hub.otherBets ?? []), ...(hub.myBets ?? [])].find((bet) => bet.id === item.betId)) || null;

/** may the same pick still go on my slip? Never offered to someone out of chips. */
export function canTail(bet: Bet | PublicBet): boolean {
  if (bet.memberId === hub.memberId || bet.status !== 'open' || !isBettingOpen() || hub.isOffline) return false;
  const isOver = bet.legs.some((leg) => ['final', 'canceled', 'postponed'].includes(hub.games[leg.gameId]?.state));
  return !isOver && !myWeek()?.isBroke;
}
