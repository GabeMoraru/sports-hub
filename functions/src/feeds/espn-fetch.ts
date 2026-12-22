/* The ESPN reads. No key. Every address gets a changing query parameter: the plain one may be 15 minutes old. */
import type {BasketballSituation, Game, League, Market} from '../../../src/model/types.ts';
import {parseBoxScore, parseDidNotPlay} from './espn-boxscore.ts';
import type {BoxScore} from './espn-boxscore.ts';
import {parseGameOdds} from './espn-odds.ts';
import {parsePlays} from './espn-plays.ts';
import type {Play} from './espn-plays.ts';
import {parseProps, parseRoster} from './espn-props.ts';
import type {RosterPlayer} from './espn-props.ts';
import {parseScoreboard} from './espn-scoreboard.ts';
import {parseBasketballSituation} from './espn-situation.ts';
import {fetchJson} from './http.ts';
import type {FetchLike} from './http.ts';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports';
const CORE = 'https://sports.core.api.espn.com/v2/sports';

const PATHS: Record<League, {sport: string; league: string; scoreboard: Record<string, string>}> = {
  nba: {sport: 'basketball', league: 'nba', scoreboard: {}},
  nfl: {sport: 'football', league: 'nfl', scoreboard: {}},
  mlb: {sport: 'baseball', league: 'mlb', scoreboard: {}},
  // every Division I (basketball) and FBS (football) game, not only the ranked ones
  ncaab: {sport: 'basketball', league: 'mens-college-basketball', scoreboard: {groups: '50', limit: '500'}},
  ncaaf: {sport: 'football', league: 'college-football', scoreboard: {groups: '80', limit: '500'}},
};
/** the most propBets ESPN serves at once; asking for more gets 25 */
const PROP_PAGE_SIZE = '1000';

export interface EspnOptions {
  fetch: FetchLike;
  now?: () => number;
}

export function createEspn({fetch, now = Date.now}: EspnOptions) {
  let reads = 0;
  const read = (url: string, query: Record<string, string> = {}) =>
    fetchJson(fetch, `${url}?${new URLSearchParams({...query, _: `${now()}.${reads++}`})}`);
  const site = (league: League, rest: string) => `${SITE}/${PATHS[league].sport}/${PATHS[league].league}/${rest}`;
  const competition = (league: League, gameId: string) =>
    `${CORE}/${PATHS[league].sport}/leagues/${PATHS[league].league}/events/${gameId}/competitions/${gameId}`;
  const summary = (league: League, gameId: string) => read(site(league, 'summary'), {event: gameId});

  return {
    /** `date` is YYYYMMDD (US); without it ESPN answers with the current day, or week for the NFL */
    async scoreboard(league: League, date?: string): Promise<Game[]> {
      const query = {...PATHS[league].scoreboard, ...(date ? {dates: date} : {})};
      return parseScoreboard(league, await read(site(league, 'scoreboard'), query));
    },
    /** spread, total and moneyline, pregame and, while ESPN has them, live */
    async gameOdds(league: League, gameId: string): Promise<Market[]> {
      // a slow answer may be as old as its question
      const checkedAt = now();
      return parseGameOdds(league, gameId, await read(`${competition(league, gameId)}/odds`), checkedAt);
    },
    /** fouls and timeouts; football's and baseball's situation comes with the scoreboard */
    async basketballSituation(gameId: string): Promise<BasketballSituation | null> {
      return parseBasketballSituation(await read(`${competition('nba', gameId)}/situation`));
    },
    async roster(league: League, teamId: string): Promise<RosterPlayer[]> {
      // without a limit a college football roster stops at 100
      return parseRoster(teamId, await read(site(league, `teams/${teamId}/roster`), {limit: '500'}));
    },
    /** NBA and MLB only. `roster` is both teams' (roster()), which changes rarely: cache it. */
    async props(league: 'nba' | 'mlb', gameId: string, roster: RosterPlayer[]): Promise<Market[]> {
      const url = `${competition(league, gameId)}/odds/100/propBets`;
      const checkedAt = now();
      const first = await read(url, {limit: PROP_PAGE_SIZE});
      const pageCount = (first as {pageCount?: number} | null)?.pageCount ?? 1;
      const rest = await Promise.all(
        Array.from({length: Math.max(0, pageCount - 1)}, (_, i) =>
          read(url, {limit: PROP_PAGE_SIZE, page: String(i + 2)}),
        ),
      );
      return parseProps(gameId, [first, ...rest], roster, checkedAt);
    },
    async boxScore(league: League, gameId: string): Promise<BoxScore> {
      return parseBoxScore(league, await summary(league, gameId));
    },
    /** athlete ids of a team who did not play: football box scores list only players with a statistic */
    async didNotPlay(league: League, gameId: string, teamId: string): Promise<string[]> {
      return parseDidNotPlay(await read(`${competition(league, gameId)}/competitors/${teamId}/roster`));
    },
    async plays(league: League, gameId: string): Promise<Play[]> {
      return parsePlays(await summary(league, gameId));
    },
  };
}
