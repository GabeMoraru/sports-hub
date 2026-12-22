/* What the server needs from the feeds, whoever provides them: realFeeds.ts wires ESPN and SportsGameOdds, tests make
   their own. Every read is fresh. */
import type {GameFacts} from '../../src/model/settlement.ts';
import type {Game, GameSituation, League, Market, PlayerStats} from '../../src/model/types.ts';
import type {Play} from './feeds/index.ts';

export interface PropsRequest {
  game: Game;
  /** SportsGameOdds' id for the game, once a read has found it */
  sgoEventId: string | null;
  /** the league's games around the same time, this one included: finding one id reads them all */
  gamesAround: readonly Game[];
  /** what the read may cost, in SportsGameOdds events */
  maximumEvents: number;
}
export interface PropsAnswer {
  games: {gameId: string; sgoEventId: string | null; markets: Market[]}[];
  /** what it cost, in SportsGameOdds events */
  events: number;
}

/** a read that failed before the source gave anything: it cost `events` and no more */
export class PropsReadError extends Error {
  readonly events: number;
  constructor(cause: unknown, events: number) {
    super('Reading props failed', {cause});
    this.events = events;
  }
}

export interface FeedSource {
  /** today's games (this week's for the NFL), or those of the American day `at` falls on */
  scoreboard(league: League, at?: number): Promise<Game[]>;
  /** spread, total and moneyline: pregame, and live once there are some */
  gameOdds(league: League, gameId: string): Promise<Market[]>;
  /** player props before the start */
  props(request: PropsRequest): Promise<PropsAnswer>;
  plays(league: League, gameId: string): Promise<Play[]>;
  /** an NBA game's fouls and timeouts; every other league's situation comes with its scoreboard */
  situation(game: Game): Promise<GameSituation | null>;
  /** these players' numbers so far; a player or a number that is not known is left out */
  playerStats(game: Game, playerIds: readonly string[]): Promise<Record<string, PlayerStats>>;
  /** the final box score, with what the rules need to grade props on these players; null while it is not final */
  boxScore(game: Game, playerIds: readonly string[]): Promise<Pick<GameFacts, 'players' | 'didNotPlay'> | null>;
}

/** these leagues' props cost SportsGameOdds events; ESPN's are free */
export const isPropsReadCounted = (league: League): league is 'nfl' | 'ncaaf' | 'ncaab' =>
  league !== 'nba' && league !== 'mlb';
