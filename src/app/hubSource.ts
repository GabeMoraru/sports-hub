/* What the store (hub.svelte.ts) needs from wherever the data lives: firebaseSource.ts (the real hub) and
   sample/ (a made-up one). Screens never import this; they read the store. Every watch calls `next` with the current
   value once it is known and on each change, and returns its stop. One that breaks off starts again by itself. */
import type {FreshNumbers} from '../model/betting.ts';
import type {BoardNow} from '../model/board.ts';
import type {CardSide, CardTable, DailyCard} from '../model/dailyCard.ts';
import type {PlateRow} from '../model/plate.ts';
import type {GroupParlay} from '../model/groupParlay.ts';
import type {MemberHistory} from '../model/honours.ts';
import type {RailEntry} from '../model/rail.ts';
import type {
  Bet,
  FeedItem,
  Game,
  HeadToHead,
  League,
  Market,
  Member,
  PickReason,
  PlayerStats,
  PlayoffMatch,
  Reaction,
  SelectionSide,
  Standing,
  Week,
} from '../model/types.ts';
import type {PushDevice} from '../model/push.ts';
import type {PublicBet} from '../model/visibility.ts';

/** how many of my newest bets the store holds */
export const MY_BETS_LIMIT = 100;

export type Stop = () => void;
export type Watch<Value> = (next: (value: Value) => void) => Stop;

/** who is looking: not signed in, signed in without a username yet, or a member */
export type SessionState = 'loading' | 'signedOut' | 'choosingUsername' | 'ready';
export interface Session {
  state: SessionState;
  /** null until signed in */
  memberId: string | null;
  /** the data shown is the last copy: the server is out of reach */
  isOffline: boolean;
}

export interface Bankroll {
  memberId: string;
  chips: number;
}

/** another member's bet, as much of it as may be seen now */
export type {PublicBet};

/** a league's games today and their pregame game lines */
export type Board = BoardNow;

/** a game as it is being played: the newest score, clock and situation, its live markets and the players bet on */
export interface LiveGame {
  gameId: string;
  game: Game;
  markets: Market[];
  players: Record<string, PlayerStats>;
  /** when the server last read this game's prices. A market's own `checkedAt` stands still while its price does. Missing:
      not known, so never judged old. */
  checkedAt?: number;
}

export interface Season {
  seasonId: string;
  standings: Standing[];
  bracket: PlayoffMatch[];
  headToHead: HeadToHead[];
  /** from the playoffs on: everyone out of the bracket, best first; empty without a Plate */
  plate: PlateRow[];
  /** who won last season's Plate */
  plateHolderId: string | null;
}

export interface PlaceBetLeg {
  marketId: string;
  side: SelectionSide;
  /** what the bettor was looking at when they tapped */
  seenLine: number | null;
  seenPrice: number;
}

export interface PlaceBetInput {
  /** the same id never places two bets: a retry is safe */
  requestId: string;
  legs: PlaceBetLeg[];
  /** two picks from one game: their one price on screen */
  seenSameGamePrice?: number;
  stake: number;
  useBoost: boolean;
  isAllIn: boolean;
  isShared: boolean;
  pickReason?: PickReason | null;
  tailedBetId?: string;
  fadedBetId?: string;
  groupParlayId?: string;
}
/** a pick for a group parlay: a new one when there is no `groupParlayId` */
export interface GroupPickInput {
  groupParlayId: string | null;
  marketId: string;
  side: SelectionSide;
}

export const CALL_CODES = [
  'marketSuspended',
  'marketClosed',
  'oddsChanged',
  'notEnoughChips',
  'stakeTooSmall',
  'gameLimit',
  'liveGameLimit',
  'bothSides',
  'sameGameParlay',
  'sameGameTied',
  'sameGameUnpriced',
  'tooManyLegs',
  'noBoostsLeft',
  'allInUsed',
  'bettingClosed',
  'notAMember',
  'noOtherSide',
  'groupParlayGone',
  'groupNotOn',
  'groupParlayLocked',
  'groupGameTaken',
  'groupParlayOpen',
  'groupParlaysFull',
  'groupTooShort',
  'groupNotStarter',
  'usernameTaken',
  'usernameNotAllowed',
  'signUpsFull',
  'pickLocked',
  'alreadySignedUp',
  'usernameChangedRecently',
  'tooManyRequests',
] as const;
/** offline: the request never got an answer, so what it asked may have been done all the same (retry with the same
    requestId); unknown: the server failed without a reason, which says no more than that */
export type CallCode = (typeof CALL_CODES)[number] | 'offline' | 'unknown';

/** a leg's numbers as the server just read them, sent with a refused pregame price */
export type PriceChange = FreshNumbers;

/** how a call fails, whichever source answered it */
export class CallError extends Error {
  readonly code: CallCode;
  /** with `oddsChanged`: the fresh numbers to show and accept */
  readonly legs: PriceChange[];
  /** with `usernameChangedRecently`: when it may change again; null when the server did not say */
  readonly retryAt: number | null;
  constructor(
    code: CallCode,
    {cause, legs = [], retryAt = null}: {cause?: unknown; legs?: PriceChange[]; retryAt?: number | null} = {},
  ) {
    super(code, {cause});
    this.name = 'CallError';
    this.code = code;
    this.legs = legs;
    this.retryAt = retryAt;
  }
}

/** my own place at a game's rail, for as long as its screen is in front */
export interface RailPlace {
  /** one of the four, for everyone there to see; rejects when it was not taken */
  throwSlip(reaction: Reaction): Promise<void>;
  leave: Stop;
}

export interface HubSource {
  readonly isSample: boolean;
  watchSession: Watch<Session>;
  watchMembers: Watch<Member[]>;
  /** the newest week, null before the first one opens */
  watchWeek: Watch<Week | null>;
  watchBankrolls(weekId: string, everyone: boolean, next: (bankrolls: Bankroll[]) => void): Stop;
  /** `isSaved`: this device's own copy, not the server's word */
  watchBoard(league: League, next: (board: Board, isSaved?: boolean) => void): Stop;
  /** games by id, for bets and live boards whose game has left today's boards */
  watchGames(gameIds: string[], next: (games: Game[]) => void): Stop;
  watchProps(gameId: string, next: (markets: Market[]) => void): Stop;
  watchLive(gameId: string, next: (live: LiveGame | null) => void): Stop;
  /** my own bets, newest first, open and settled */
  watchMyBets: Watch<Bet[]>;
  /** other members' bets of a week that I may see now */
  watchOtherBets(weekId: string, next: (bets: PublicBet[]) => void): Stop;
  /** a week's tickets members build together, as they were stored: some may be over (groupStage in model/groupParlay.ts) */
  watchGroupParlays(weekId: string, next: (parlays: GroupParlay[]) => void): Stop;
  watchSeason(seasonId: string, next: (season: Season) => void): Stop;
  /** a member's final weeks and finished seasons; null before their first */
  watchHistory(memberId: string, next: (history: MemberHistory | null) => void): Stop;
  /** newest first */
  watchFeed: Watch<FeedItem[]>;

  /** the two newest daily cards, the newest first */
  watchCards: Watch<DailyCard[]>;
  /** my own sides on a week's cards, by game */
  watchMyCardPicks(weekId: string, next: (sides: Record<string, CardSide>) => void): Stop;
  /** the newest week that has cards; null before the first */
  watchCardTable: Watch<CardTable | null>;

  /** the public half of the key notifications are sent with; null: the server does not send any yet */
  watchPushKey: Watch<string | null>;

  /** the server's clock less this phone's, in ms */
  watchClock: Watch<number>;

  /** says a live board is on screen (the server then reads that game's prices); returns the release */
  watching(gameId: string): Stop;
  /** Shows me to everyone who is at this game's rail, and them to me. `next`: all of them, me included */
  joinRail(gameId: string, next: (rail: RailEntry[]) => void): RailPlace;

  /** these reject with a CallError */
  /** says a game's screen opened: the server refreshes its props if they are old */
  openGame(gameId: string): Promise<void>;
  placeBet(input: PlaceBetInput): Promise<Bet>;
  answerOddsChange(betId: string, accept: boolean): Promise<Bet>;
  /** signs in with Google (the sample just moves on to choosing a username) */
  signIn(): Promise<void>;
  createProfile(username: string, usePhoto: boolean): Promise<Member>;
  changeUsername(username: string): Promise<Member>;
  react(feedItemId: string, reaction: Reaction | null): Promise<void>;
  shareBet(betId: string): Promise<void>;
  /** these three answer the ticket as it is now; null once its last pick is off */
  addToGroupParlay(pick: GroupPickInput): Promise<GroupParlay | null>;
  takeBackGroupPick(groupParlayId: string): Promise<GroupParlay | null>;
  lockGroupParlay(groupParlayId: string): Promise<GroupParlay | null>;
  pickCardSide(cardId: string, gameId: string, side: CardSide): Promise<void>;
  /** where to send this device's notifications, and which; the same `deviceId` again replaces it */
  savePushDevice(device: PushDevice): Promise<void>;
  removePushDevice(deviceId: string): Promise<void>;
  sendTestPush(deviceId: string): Promise<void>;
}
