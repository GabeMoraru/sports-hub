/* The shape of the store (hub.svelte.ts), apart so its wiring needs no circular import. */
import type {GroupParlay} from '../model/groupParlay.ts';
import type {CardSide, CardTable, DailyCard} from '../model/dailyCard.ts';
import type {MemberHistory} from '../model/honours.ts';
import type {PlateRow} from '../model/plate.ts';
import type {
  Bet,
  FeedItem,
  Game,
  HeadToHead,
  League,
  Market,
  Member,
  PlayerStats,
  PlayoffMatch,
  Standing,
  Week,
} from '../model/types.ts';
import type {Board, PublicBet, Season, SessionState} from './hubSource.ts';

export interface HubState {
  status: SessionState;
  isOffline: boolean;
  /** the code or the SDK behind the store could not be fetched: nothing arrives until the page is loaded again */
  hasLoadFailed: boolean;
  isStale: boolean;
  isSample: boolean;
  /** the newest moment the server read the prices on the boards */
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
  /** live games whose prices have stopped coming, by id: nobody can bet them (marketsOfGame) */
  quietLive: Record<string, boolean>;
  /** by game, then by player: the numbers so far of those bet on; read through statsOf */
  livePlayers: Record<string, Record<string, PlayerStats>>;
  myBets: Bet[] | null;
  otherBets: PublicBet[] | null;
  /** this week's, as stored; read through groupParlays.ts, which leaves out the ones that are over */
  groupParlays: GroupParlay[] | null;
  standings: Standing[] | null;
  bracket: PlayoffMatch[] | null;
  headToHead: HeadToHead[] | null;
  /** read through plate.ts */
  plate: PlateRow[] | null;
  plateHolderId: string | null;
  feed: FeedItem[] | null;
  /** the two newest daily cards, the newest first; read through dailyCard.svelte.ts */
  cards: DailyCard[] | null;
  /** my sides on the newest card's week, by game */
  cardPicks: Record<string, CardSide>;
  /** the week's table and everyone's runs, while `showCardTable` asks for it; undefined while it loads */
  cardTable: CardTable | null | undefined;
  /** by member, while `showHistory` asks for it; missing while it loads */
  history: Record<string, MemberHistory | null>;
  /** seasons gone by, by id, while `showSeason` asks for one; missing while it loads. The next season opens within moments
      of a final, so this is where a champion is read (crowning.ts) */
  finishedSeasons: Record<string, Pick<Season, 'standings' | 'bracket' | 'plate'>>;
}

export const emptyHub = () => ({
  status: 'loading' as SessionState,
  isOffline: false,
  hasLoadFailed: false,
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
  quietLive: {},
  livePlayers: {},
  myBets: null,
  otherBets: null,
  groupParlays: null,
  standings: null,
  bracket: null,
  headToHead: null,
  plate: null,
  plateHolderId: null,
  feed: null,
  cards: null,
  cardPicks: {},
  cardTable: undefined,
  history: {},
  finishedSeasons: {},
});
