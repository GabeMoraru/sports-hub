/* The shape of the club store (club.svelte.ts), apart so its wiring needs no circular import. */
import type {
  Bet,
  FeedItem,
  Game,
  League,
  Market,
  Member,
  PlayoffMatch,
  Rivalry,
  Standing,
  Week,
} from '../model/types.ts';
import type {Board, PublicBet, SessionState} from './clubSource.ts';

export interface ClubState {
  status: SessionState;
  isOffline: boolean;
  isStale: boolean;
  isSample: boolean;
  updatedAt: number | null;
  memberId: string | null;
  members: Member[] | null;
  week: Week | null | undefined;
  chips: number | null;
  bankrolls: Record<string, number>;
  boards: Partial<Record<League, Board>>;
  /** every game heard of, by id; read through gameById */
  games: Record<string, Game>;
  props: Record<string, Market[]>;
  liveMarkets: Record<string, Market[]>;
  myBets: Bet[] | null;
  otherBets: PublicBet[] | null;
  standings: Standing[] | null;
  bracket: PlayoffMatch[] | null;
  rivalries: Rivalry[] | null;
  readonly rivalry: Rivalry | null;
  feed: FeedItem[] | null;
}

export const emptyClub = () => ({
  status: 'loading' as SessionState,
  isOffline: false,
  isStale: false,
  updatedAt: null,
  memberId: null,
  members: null,
  week: undefined,
  chips: null,
  bankrolls: {},
  boards: {},
  games: {},
  props: {},
  liveMarkets: {},
  myBets: null,
  otherBets: null,
  standings: null,
  bracket: null,
  rivalries: null,
  feed: null,
});
