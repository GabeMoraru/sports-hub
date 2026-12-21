/* The last copy of what matters most, so a relaunch shows something before (or without) the server. Small on purpose:
   it syncs with the account like every persisted value. */
import {persisted} from '../kit/persisted.svelte.ts';
import type {Bet, FeedItem, Game, HeadToHead, Member, Standing, Week} from '../model/types.ts';

export interface LastSeen {
  savedAt: number;
  memberId: string;
  members: Member[];
  week: Week | null;
  chips: number | null;
  myBets: Bet[];
  games: Game[];
  standings: Standing[];
  headToHead: HeadToHead[];
  feed: FeedItem[];
}

export const KEPT_BETS = 20;
export const KEPT_FEED = 10;

const listIn = <Value>(value: unknown, field: string): Value[] => {
  const list = Array.isArray(value) ? (value as unknown[]) : [];
  return list.filter((one) => !!one && typeof (one as Record<string, unknown>)[field] === 'string') as Value[];
};

function normalize(saved: unknown): {copy: LastSeen | null} {
  const copy = (saved as {copy?: Partial<LastSeen>} | null)?.copy;
  if (!copy || typeof copy.memberId !== 'string' || typeof copy.savedAt !== 'number') return {copy: null};
  return {
    copy: {
      savedAt: copy.savedAt,
      memberId: copy.memberId,
      members: listIn<Member>(copy.members, 'username'),
      week: typeof copy.week?.id === 'string' ? copy.week : null,
      chips: typeof copy.chips === 'number' ? copy.chips : null,
      myBets: listIn<Bet>(copy.myBets, 'id').filter((bet) => Array.isArray(bet.legs)),
      games: listIn<Game>(copy.games, 'id').filter((game) => !!game.home && !!game.away),
      standings: listIn<Standing>(copy.standings, 'memberId'),
      headToHead: listIn<HeadToHead>(copy.headToHead, 'memberId'),
      feed: listIn<FeedItem>(copy.feed, 'id'),
    },
  };
}

export const lastSeen = persisted('lastSeen', 1, normalize);
