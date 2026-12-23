/* What Home says about the week: how mine is going, my place, and my playoff match. Read inside
   `$derived`. Places and profits of this week come from the week's own table, so every tab says the same. */
import {championOf} from '../model/season.ts';
import type {Bet, FeedItem, PlayoffMatch, Standing} from '../model/types.ts';
import type {PublicBet} from './hubSource.ts';
import {hub, memberById} from './hub.svelte.ts';
import {plateTable} from './plate.ts';
import {isMySeasonHeld} from './unseenResults.svelte.ts';
import {areEveryonesProfitsOut, profitIn, weekRows} from './table.svelte.ts';

export interface MyPlace {
  /** what the place is in: the season while betting is open, then the week being decided; or the Plate */
  in: 'season' | 'week' | 'plate';
  /** null: none yet, or held back until I have seen my results */
  place: number | null;
  previousPlace: number | null;
  /** the season's record, "41-25" */
  record: string | null;
  /** this week's profit; null: held back until I have seen it, or not known */
  profit: number | null;
}

const recordOf = ({wins, losses, ties}: Pick<Standing, 'wins' | 'losses' | 'ties'>) =>
  wins + losses + ties ? [wins, losses, ...(ties ? [ties] : [])].join('-') : null;

export const isBettingOpen = () => hub.week?.status === 'open';

/**
 * Where I stand, in one line. While betting is open, and until I have watched everyone's profit revealed: my place in the
 * season. After that: my place this week. Null while loading.
 */
export function myPlace(): MyPlace | null {
  const {standings, memberId, members} = hub;
  if (!standings || !memberId || !members) return null;
  const week = weekRows();
  const mine = standings.find((one) => one.memberId === memberId);
  const all = {record: mine ? recordOf(mine) : null, profit: profitIn(week, memberId)};
  if (areEveryonesProfitsOut()) {
    const place = week.find((row) => row.memberId === memberId)?.place ?? null;
    return {...all, in: 'week', place, previousPlace: null};
  }
  const isUnderWay = standings.some((one) => recordOf(one) !== null);
  if (!mine || !isUnderWay || isMySeasonHeld())
    return {...all, in: 'season', record: null, place: null, previousPlace: null};
  return {...all, in: 'season', place: mine.rank, previousPlace: mine.previousRank};
}

/** The same in the Plate's table, for someone out of the bracket; null for anyone else, and while it says nothing yet. */
export function myPlatePlace(): MyPlace | null {
  const table = plateTable();
  if (!table) return null;
  // as it stands, it tells how everyone's week is going
  const rows = areEveryonesProfitsOut() ? table.rows : hub.plate!;
  const mine = rows.find((row) => row.memberId === hub.memberId);
  if (!mine) return null;
  const {place, previousPlace} = mine;
  return {in: 'plate', place, previousPlace, record: recordOf(mine), profit: profitIn(weekRows(), mine.memberId)};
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
      profit: id && (id === memberId || areEveryonesProfitsOut()) ? profitIn(rows, id) : null,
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
