/* What Home says about the week: how mine is going, who is just ahead and behind, and my playoff match. Read inside
   `$derived`. Places and profits of this week come from the week's own table, so every tab says the same. */
import {championOf} from '../model/season.ts';
import type {Bet, FeedItem, PlayoffMatch, Standing} from '../model/types.ts';
import type {PublicBet} from './hubSource.ts';
import {hub, memberById} from './hub.svelte.ts';
import {isOutOfChips} from './mySeason.ts';
import {isInPlate, plateTable} from './plate.ts';
import {isMySeasonHeld} from './unseenResults.svelte.ts';
import {profitIn, weekRows} from './table.svelte.ts';

export interface StandingRow {
  memberId: string;
  username: string;
  isMe: boolean;
  /** null: no places yet */
  place: number | null;
  previousPlace: number | null;
  /** the season's record, "41-25" */
  record: string | null;
  /** this week's profit; null: hidden from me until betting closes, held back until I have seen it, or not known */
  profit: number | null;
}

const recordOf = ({wins, losses, ties}: Pick<Standing, 'wins' | 'losses' | 'ties'>) =>
  [wins, losses, ...(ties ? [ties] : [])].join('-');
const NEIGHBOURS = 1;
/** me with the one ahead and the one behind; at either end, the two nearest */
function around<Row extends {isMe: boolean}>(rows: Row[]): Row[] {
  const mine = rows.findIndex((row) => row.isMe);
  if (mine < 0) return [];
  const size = NEIGHBOURS * 2 + 1;
  const start = Math.max(0, Math.min(mine - NEIGHBOURS, rows.length - size));
  return rows.slice(start, start + size);
}

export const isBettingOpen = () => hub.week?.status === 'open';
const isSeasonUnderWay = () => !!hub.standings?.some((one) => one.wins + one.losses + one.ties > 0);

/**
 * Three rows of a standings board. While betting is open: the season's places, with only my week filled in. Once it
 * closes: this week's places, by profit. Before anyone has a result, or while mine wait to be seen: only me, no place. Null while loading.
 */
export function standingRows(): StandingRow[] | null {
  const {standings, memberId, members} = hub;
  if (!standings || !memberId || !members) return null;
  const week = weekRows();
  const rowOf = (id: string, place: number | null, standing?: Standing): StandingRow => ({
    memberId: id,
    username: memberById(id)?.username ?? 'Someone',
    isMe: id === memberId,
    place,
    previousPlace: null,
    record: standing ? recordOf(standing) : null,
    profit: profitIn(week, id),
  });
  if (!isBettingOpen() && Object.keys(hub.bankrolls).length > 1) {
    const rows = week.map(({memberId: id, place}) =>
      rowOf(
        id,
        place,
        standings.find((one) => one.memberId === id),
      ),
    );
    const placed = rows.filter((row) => row.place !== null);
    const mine = rows.find((row) => row.isMe);
    // no place for a week that can't count, or for mine until I have seen my results: it would tell
    return mine?.place === null ? [...placed.slice(0, NEIGHBOURS * 2), mine] : around(placed);
  }
  const ranked = [...standings].sort((a, b) => a.rank - b.rank);
  if (!isSeasonUnderWay() || isMySeasonHeld() || !ranked.some((one) => one.memberId === memberId))
    return [rowOf(memberId, null)];
  return around(ranked.map((one) => ({...rowOf(one.memberId, one.rank, one), previousPlace: one.previousRank})));
}

/** Three rows of the Plate's table, for someone out of the bracket; null for anyone else, and while it says nothing yet. */
export function plateBoard(): StandingRow[] | null {
  const table = plateTable();
  if (!table || !isInPlate(hub.memberId)) return null;
  const week = weekRows();
  const rows = table.rows.map((row): StandingRow => ({
    memberId: row.memberId,
    username: memberById(row.memberId)?.username ?? 'Someone',
    isMe: row.memberId === hub.memberId,
    place: row.place,
    previousPlace: row.previousPlace,
    record: row.wins + row.losses + row.ties ? recordOf(row) : null,
    profit: profitIn(week, row.memberId),
  }));
  // nobody has a playoff week behind them yet: there is no one ahead
  return rows.some(({place}) => place !== null) ? around(rows) : rows.filter(({isMe}) => isMe);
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
export type MyPlayoffs =
  | {match: MyMatch}
  | {match: null; headline: string; text: string; /** 'Out in the semifinals'; '' for anyone else */ lostIn: string};

const ROUND_NAMES = ['Final', 'Semifinal', 'Quarterfinal'];
const isMine = (match: PlayoffMatch) => match.higherSeedId === hub.memberId || match.lowerSeedId === hub.memberId;

/** null outside the playoffs, or while the bracket loads */
export function myPlayoffs(): MyPlayoffs | null {
  const {bracket, standings, week, memberId} = hub;
  if (week?.stage !== 'playoffs' || !bracket?.length || !standings) return null;
  // who I play next, or that I am out, tells how last week went
  if (isMySeasonHeld())
    return {
      match: null,
      headline: 'Your results come first',
      text: 'Your match shows once you’ve seen them.',
      lostIn: '',
    };
  const lastRound = Math.max(...bracket.map((match) => match.round));
  const roundName = (match: PlayoffMatch) => ROUND_NAMES[lastRound - match.round] ?? `Round ${match.round}`;
  const seeds = [...standings].filter((one) => one.isInPlayoffPosition).sort((a, b) => a.rank - b.rank);
  const playing = bracket.find((match) => isMine(match) && !match.winnerId);
  if (playing) {
    const rows = weekRows();
    const player = (id: string | null) => ({
      memberId: id,
      username: id && (memberById(id)?.username ?? 'Someone'),
      seed: id ? seeds.findIndex((one) => one.memberId === id) + 1 || null : null,
      isMe: id === memberId,
      profit: id === null ? null : profitIn(rows, id),
    });
    return {
      match: {roundName: roundName(playing), players: [player(playing.higherSeedId), player(playing.lowerSeedId)]},
    };
  }
  if (championOf(bracket) === memberId)
    return {match: null, headline: 'You won the season', text: 'Nobody left to beat until the next one.', lostIn: ''};
  // not the first match I played: the one I did not come through
  const lostIn = bracket.find((match) => isMine(match) && match.winnerId !== null && match.winnerId !== memberId);
  const mine = standings.find((one) => one.memberId === memberId);
  const words = lostIn ? `Out in the ${roundName(lostIn).toLowerCase()}${lostIn.round === lastRound ? '' : 's'}` : '';
  return {
    match: null,
    lostIn: words,
    headline: words || 'Out of the playoffs',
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
  return !isOver && !isOutOfChips();
}
