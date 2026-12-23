/* The shared vocabulary: what a game, a line, a bet and a season are. Plain data, used by the phone, the server
   (functions/) and the tests. Times are epoch milliseconds, chips are whole numbers, prices are American odds
   (whole numbers, never between -100 and 100). */

export type League = 'nba' | 'nfl' | 'mlb' | 'ncaab' | 'ncaaf';
export const LEAGUES: readonly League[] = ['nfl', 'nba', 'ncaaf', 'ncaab', 'mlb'];

export type AmericanPrice = number;
export type GameState = 'scheduled' | 'live' | 'final' | 'postponed' | 'canceled';

export interface Team {
  id: string;
  abbreviation: string;
  name: string;
  /** the name without the nickname ("Delaware"), which other sources often use alone */
  location?: string;
  /** #rrggbb */
  color: string;
  alternateColor: string;
  logoUrl: string;
}

export interface Game {
  /** ESPN's event id */
  id: string;
  league: League;
  startsAt: number;
  state: GameState;
  home: Team;
  away: Team;
  homeScore: number | null;
  awayScore: number | null;
  /** as fans say it: "Q3 4:12", "Halftime", "Final/OT"; empty before the start */
  clockLabel: string;
  /** baseball only: officially over after five to eight innings. Left out unless the feed is sure. */
  isShortened?: true;
  /** only while it is played, and only when the feed says; stored copies without one are normal */
  situation?: GameSituation;
}

/** Football, on a down. Between plays that have none (a kickoff, a try) there is no situation. */
export interface FootballSituation {
  kind: 'football';
  possession: 'home' | 'away';
  /** 1 to 4 */
  down: number;
  /** yards to a first down */
  distance: number;
  /** yards from the home team's goal line to the ball, 1 to 99 */
  yardLine: number;
  homeTimeouts?: number;
  awayTimeouts?: number;
}
export interface BaseballSituation {
  kind: 'baseball';
  onFirst: boolean;
  onSecond: boolean;
  onThird: boolean;
  balls: number;
  strikes: number;
  outs: number;
  batter?: string;
  pitcher?: string;
}
/** NBA only: ESPN's college numbers stay at zero */
export interface BasketballSituation {
  kind: 'basketball';
  /** this quarter's */
  homeFouls: number;
  awayFouls: number;
  /** shoots free throws at every foul: the other side has used up its own */
  isHomeInBonus: boolean;
  isAwayInBonus: boolean;
  homeTimeouts?: number;
  awayTimeouts?: number;
}
export type GameSituation = FootballSituation | BaseballSituation | BasketballSituation;

export type MarketKind = 'moneyline' | 'spread' | 'total' | 'playerProp';
export type MarketPhase = 'pregame' | 'live';
/** suspended: shown with a lock, takes no bets. closed: gone for good */
export type MarketStatus = 'open' | 'suspended' | 'closed';
export type SelectionSide = 'home' | 'away' | 'over' | 'under' | 'yes';

export interface Selection {
  /** `<marketId>:<side>` */
  id: string;
  side: SelectionSide;
  /** the spread from this side's point of view (-3.5), the total or prop number (47.5); null for a moneyline */
  line: number | null;
  price: AmericanPrice;
}

/** the statistics a prop can be settled on, from ESPN's final box score */
export type PropStat =
  | 'points'
  | 'rebounds'
  | 'assists'
  | 'threes'
  | 'pointsReboundsAssists'
  | 'passingYards'
  | 'passingTouchdowns'
  | 'rushingYards'
  | 'receivingYards'
  | 'receptions'
  | 'anytimeTouchdown'
  | 'strikeouts'
  | 'hits'
  | 'totalBases'
  | 'homeRuns';

/** a player's numbers so far; only the known ones */
export type PlayerStats = Partial<Record<PropStat, number>>;

export interface PropSubject {
  /** ESPN's athlete id */
  playerId: string;
  playerName: string;
  teamId: string;
  stat: PropStat;
}

export interface Market {
  /** `<gameId>:<kind>` or `<gameId>:playerProp:<playerId>:<stat>:<line>`; a live market ends in `:live` */
  id: string;
  gameId: string;
  kind: MarketKind;
  phase: MarketPhase;
  status: MarketStatus;
  /** two sides, or one for a prop offered one way: 'yes', or an 'over' alone (some college props) */
  selections: Selection[];
  prop: PropSubject | null;
  /** when the source was last read, and when the line or price last moved */
  checkedAt: number;
  movedAt: number;
}

export type BetStatus =
  /** a live bet waiting out its hold */
  | 'pending'
  /** the hold ended on a worse price: the bettor has to accept `offeredPrice` or walk away */
  | 'oddsChanged'
  | 'open'
  | 'won'
  | 'lost'
  | 'push'
  /** stake returned: a canceled game, a player who sat out, a bet placed after the score it was betting on */
  | 'void'
  /** never accepted: the market locked during the hold; stake returned */
  | 'rejected';
export type LegResult = 'open' | 'won' | 'lost' | 'push' | 'void';

export interface BetLeg {
  gameId: string;
  league: League;
  marketId: string;
  marketKind: MarketKind;
  phase: MarketPhase;
  side: SelectionSide;
  line: number | null;
  /** the price accepted, fixed for good */
  price: AmericanPrice;
  prop: PropSubject | null;
  /** "Chiefs -3.5", "Over 47.5", "Jalen Brunson 25+ Points" */
  label: string;
  /** "NE @ KC" */
  gameLabel: string;
  gameStartsAt: number;
  result: LegResult;
  /** a graded player prop: the player's final number. Bets settled before it was kept have none. */
  statValue?: number;
  /** a live leg voided because it was placed after a score its price had not noticed: the bettor's own doing */
  isPastPosted?: true;
}

/** why the bettor likes a pick they shared (pickReasons.ts has the words) */
export type PickReason = 'gutFeel' | 'didTheMath' | 'myTeam' | 'longShot' | 'fadingThePublic';

export interface BetOffer {
  legs: {line: number | null; price: AmericanPrice}[];
  /** walking away without an answer: the stake goes back */
  expiresAt: number;
}

export interface Bet {
  id: string;
  memberId: string;
  weekId: string;
  /** one leg is a single, 2 to 6 a parlay */
  legs: BetLeg[];
  /** a same game parlay's one price, as taken: both legs are on one game. Every other bet goes by its legs' prices. */
  sameGamePrice?: AmericanPrice;
  stake: number;
  /** what the bet pays on a win, stake included, boost included */
  payout: number;
  /** percent added to the profit on the first BOOST_STAKE_LIMIT chips; 0 without a boost */
  boostPercent: number;
  isAllIn: boolean;
  /** a bet after going broke: tracked, never counted */
  isPractice: boolean;
  status: BetStatus;
  offeredPrice: AmericanPrice | null;
  /** the new terms while `oddsChanged`: one per leg, in order (a line may have moved, not only a price) */
  offer: BetOffer | null;
  /** everyone sees it before the game starts because the bettor chose to */
  isShared: boolean;
  /** only on a shared bet; bets from before there were reasons have none */
  pickReason?: PickReason | null;
  tailedBetId: string | null;
  fadedBetId: string | null;
  /** the group parlay it is (groupParlay.ts), and whose pick each leg was, in order; '' for someone who has left */
  groupParlay?: {id: string; pickedBy: string[]};
  placedAt: number;
  acceptedAt: number | null;
  settledAt: number | null;
}

/** one change to a week's bankroll. The id makes it happen once: `<betId>:stake`, `<betId>:payout`, `<betId>:correction:<n>` */
export interface LedgerEntry {
  id: string;
  memberId: string;
  weekId: string;
  betId: string | null;
  kind: 'weeklyBankroll' | 'stake' | 'payout' | 'refund' | 'correction';
  chips: number;
  at: number;
}

export type Tier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface Member {
  id: string;
  /** chosen at sign-up, unique whatever its case: 3 to 16 letters, digits or underscores */
  username: string;
  photoUrl: string;
  tier: Tier;
  joinedAt: number;
}

export interface Week {
  /** `<seasonId>-w<number>` */
  id: string;
  seasonId: string;
  number: number;
  stage: 'regular' | 'playoffs';
  opensAt: number;
  /** the start of Monday's first game: no bets after it, live ones included */
  bettingClosesAt: number;
  /** Tuesday 6:00 Eastern: results are final */
  finalizesAt: number;
  boostedGameId: string | null;
  status: 'open' | 'bettingClosed' | 'final';
  /** the rivals of the week, drawn as it opened (rival.ts). Weeks from before there were any have none */
  pairings?: Pairing[];
}

/** two members, or three when the count is odd */
export interface Pairing {
  memberIds: string[];
}

export interface WeekResult {
  memberId: string;
  weekId: string;
  profit: number;
  settledBets: number;
  /** five settled bets and 600 chips that count (`countedOn` in limits.ts) */
  isCounted: boolean;
  /** against everyone else that week */
  wins: number;
  losses: number;
  ties: number;
}

export interface Standing {
  memberId: string;
  rank: number;
  previousRank: number | null;
  wins: number;
  losses: number;
  ties: number;
  /** the weekly win shares added up (40% for a missed week): what the ranking goes by */
  weekShares: number;
  totalProfit: number;
  isInPlayoffPosition: boolean;
}

export interface PlayoffMatch {
  id: string;
  round: number;
  higherSeedId: string | null;
  lowerSeedId: string | null;
  higherSeedProfit: number | null;
  lowerSeedProfit: number | null;
  winnerId: string | null;
}

/** how one person has done against another, over every counted week they both played */
export interface HeadToHead {
  memberId: string;
  opponentId: string;
  wins: number;
  losses: number;
  ties: number;
}

export type FeedKind =
  | 'bigWin'
  | 'bust'
  | 'allIn'
  | 'rankChange'
  | 'badBeat'
  | 'sharedBet'
  | 'weeklyWinner'
  | 'memberJoined'
  /** today's card (dailyCard.ts): every game on it right, and the most right in a final week */
  | 'cleanCard'
  | 'bestEye';
export type Reaction = 'fire' | 'laugh' | 'skull' | 'respect';

export interface FeedItem {
  id: string;
  kind: FeedKind;
  memberId: string;
  betId: string | null;
  text: string;
  at: number;
  /** member ids by reaction */
  reactions: Partial<Record<Reaction, string[]>>;
}
