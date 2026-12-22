/* SportsGameOdds: NFL and college player props at its DraftKings price. Every event an answer holds counts against
   2,500 per 30 days (10 requests a minute), so ask for as few as will do. The key is the server's: header x-api-key. */
import type {Game, League, Market, PropStat} from '../../../src/model/types.ts';
import type {RosterPlayer} from './espn-props.ts';
import {fetchJson} from './http.ts';
import type {FetchLike} from './http.ts';
import {isSameTeam, matchGame, matchPlayer} from './match.ts';
import {
  arePricesSane,
  isPropLinePlausible,
  parseAmericanPrice,
  parseNumber,
  propMarketId,
  selection,
} from './sanity.ts';

export type SgoLeague = 'nfl' | 'ncaaf' | 'ncaab';
const LEAGUE_IDS: Record<SgoLeague, string> = {nfl: 'NFL', ncaaf: 'NCAAF', ncaab: 'NCAAB'};

const FOOTBALL_STATS: Record<string, PropStat> = {
  passing_yards: 'passingYards',
  passing_touchdowns: 'passingTouchdowns',
  rushing_yards: 'rushingYards',
  receiving_yards: 'receivingYards',
  receiving_receptions: 'receptions',
};
const BASKETBALL_STATS: Record<string, PropStat> = {
  points: 'points',
  rebounds: 'rebounds',
  assists: 'assists',
  threePointersMade: 'threes',
  'points+rebounds+assists': 'pointsReboundsAssists',
};
const STATS: Record<SgoLeague, Record<string, PropStat>> = {
  nfl: FOOTBALL_STATS,
  ncaaf: FOOTBALL_STATS,
  ncaab: BASKETBALL_STATS,
};

/** only the odds that are read: a tenth of the full answer */
export function wantedOddIds(league: SgoLeague): string[] {
  const ids = Object.keys(STATS[league]).flatMap((stat) =>
    ['over', 'under'].map((side) => `${stat}-PLAYER_ID-game-ou-${side}`),
  );
  if (league !== 'ncaab') ids.push('touchdowns-PLAYER_ID-game-yn-yes');
  return ids;
}

interface RawBookOdds {
  available?: boolean;
  odds?: string;
  overUnder?: string;
}
interface RawOdd {
  statID?: string;
  periodID?: string;
  betTypeID?: string;
  sideID?: string;
  playerID?: string;
  byBookmaker?: {draftkings?: RawBookOdds};
}
export interface RawSgoEvent {
  eventID?: string;
  status?: {startsAt?: string; started?: boolean; cancelled?: boolean};
  teams?: Record<'home' | 'away', {teamID?: string; names?: {long?: string}} | undefined>;
  players?: Record<string, {name?: string; teamID?: string}>;
  odds?: Record<string, RawOdd>;
}

export interface SgoEventMatch {
  game: Game;
  /** pregame prop markets for the players who matched; a market missing since the last read is to be suspended */
  markets: Market[];
  /** players with a price here who matched no ESPN athlete, for the match rate */
  unmatchedPlayers: string[];
  matchedPlayers: number;
}

export function matchSgoGame(league: SgoLeague, event: RawSgoEvent, games: readonly Game[]): Game | null {
  const startsAt = Date.parse(event.status?.startsAt ?? '');
  const homeName = event.teams?.home?.names?.long;
  const awayName = event.teams?.away?.names?.long;
  if (Number.isNaN(startsAt) || !homeName || !awayName) return null;
  return matchGame({league: league satisfies League, startsAt, homeName, awayName}, games);
}

interface Priced {
  stat: PropStat;
  sgoPlayerId: string;
  over?: {price: number; line: number};
  under?: {price: number; line: number};
  /** DraftKings has an under, on offer or not; without one the over is a one-way market ("15+") */
  hasUnder?: boolean;
  yes?: number;
}

/** the event's DraftKings prices that are on offer now, by player and stat */
function offeredPrices(league: SgoLeague, event: RawSgoEvent): Priced[] {
  const priced = new Map<string, Priced>();
  for (const odd of Object.values(event.odds ?? {})) {
    const book = odd.byBookmaker?.draftkings;
    if (!book || odd.periodID !== 'game' || !odd.playerID) continue;
    const isTouchdown = odd.statID === 'touchdowns' && odd.betTypeID === 'yn' && odd.sideID === 'yes';
    const stat = isTouchdown && league !== 'ncaab' ? 'anytimeTouchdown' : STATS[league][odd.statID ?? ''];
    if (!stat || (!isTouchdown && odd.betTypeID !== 'ou')) continue;
    const key = `${odd.playerID}:${stat}`;
    const entry: Priced = priced.get(key) ?? {stat, sgoPlayerId: odd.playerID};
    if (odd.sideID === 'under') entry.hasUnder = true;
    priced.set(key, entry);
    const price = parseAmericanPrice(book.odds);
    if (book.available !== true || price === null) continue;
    const line = parseNumber(book.overUnder);
    if (isTouchdown) entry.yes = price;
    else if (line !== null && (odd.sideID === 'over' || odd.sideID === 'under')) entry[odd.sideID] = {price, line};
  }
  return [...priced.values()];
}

function propMarket(gameId: string, player: RosterPlayer, priced: Priced, checkedAt: number): Market | null {
  const {stat, over, under, yes} = priced;
  const line = stat === 'anytimeTouchdown' ? 0.5 : (over ?? under)?.line;
  if (line === undefined || (stat === 'anytimeTouchdown' && yes === undefined)) return null;
  const id = propMarketId(gameId, player.playerId, stat, line);
  let selections = yes === undefined ? [] : [selection(id, 'yes', null, yes)];
  let isOpen = yes !== undefined;
  if (stat !== 'anytimeTouchdown') {
    selections = [];
    if (over) selections.push(selection(id, 'over', over.line, over.price));
    if (under) selections.push(selection(id, 'under', under.line, under.price));
    // two sides must agree; an over alone is open only where DraftKings has no under at all
    isOpen = under
      ? !!over && over.line === under.line && arePricesSane(over.price, under.price)
      : !!over && !priced.hasUnder;
  }
  return {
    id,
    gameId,
    kind: 'playerProp',
    phase: 'pregame',
    status: isOpen && isPropLinePlausible(stat, line) ? 'open' : 'suspended',
    selections,
    prop: {...player, stat},
    checkedAt,
    movedAt: checkedAt,
  };
}

/**
 * One event against its ESPN game (matchSgoGame) and that game's two rosters. A started game has no markets: these are
 * pregame props only.
 */
export function parseSgoEvent(
  league: SgoLeague,
  event: RawSgoEvent,
  game: Game,
  roster: readonly RosterPlayer[],
  checkedAt: number,
): SgoEventMatch {
  const result: SgoEventMatch = {game, markets: [], unmatchedPlayers: [], matchedPlayers: 0};
  if (event.status?.started || event.status?.cancelled) return result;
  const {home, away} = event.teams ?? {};
  // which of SportsGameOdds' two teams is ESPN's home team: one recognised name settles both
  const isSwapped = isSameTeam(home?.names?.long ?? '', game.away) || isSameTeam(away?.names?.long ?? '', game.home);
  const teamIds = new Map([
    [home?.teamID, isSwapped ? game.away.id : game.home.id],
    [away?.teamID, isSwapped ? game.home.id : game.away.id],
  ]);
  const byPlayer = Map.groupBy(offeredPrices(league, event), (priced) => priced.sgoPlayerId);
  // two SportsGameOdds players landing on one athlete means neither is certain
  const claims = new Map<string, {player: RosterPlayer; prices: Priced[]; names: string[]}>();
  for (const [sgoPlayerId, prices] of byPlayer) {
    const sgoPlayer = event.players?.[sgoPlayerId];
    const teamId = teamIds.get(sgoPlayer?.teamID);
    const name = sgoPlayer?.name ?? sgoPlayerId;
    const teamRoster = roster.filter((p) => p.teamId === teamId);
    const player = teamId ? matchPlayer(name, teamRoster) : null;
    if (!player) {
      result.unmatchedPlayers.push(name);
      continue;
    }
    const claim = claims.get(player.playerId) ?? {player, prices, names: []};
    claim.names.push(name);
    claims.set(player.playerId, claim);
  }
  for (const {player, prices, names} of claims.values()) {
    if (names.length > 1) {
      result.unmatchedPlayers.push(...names);
      continue;
    }
    result.matchedPlayers++;
    result.markets.push(...prices.flatMap((priced) => propMarket(game.id, player, priced, checkedAt) ?? []));
  }
  return result;
}

export interface SgoQuery {
  league: SgoLeague;
  /** the most events this read may cost */
  maximumEvents: number;
  startsAfter?: number;
  startsBefore?: number;
  /** read these events alone (the league and times are then ignored by SportsGameOdds) */
  eventIds?: string[];
  cursor?: string;
}

export function sgoEventsUrl(query: SgoQuery): string {
  const {league, maximumEvents, startsAfter, startsBefore, eventIds, cursor} = query;
  if (!Number.isInteger(maximumEvents) || maximumEvents < 1) throw new Error('maximumEvents must be at least 1');
  const parameters = new URLSearchParams({
    leagueID: LEAGUE_IDS[league],
    oddsAvailable: 'true',
    bookmakerID: 'draftkings',
    oddIDs: wantedOddIds(league).join(','),
    limit: String(Math.min(maximumEvents, eventIds?.length ?? maximumEvents)),
  });
  if (eventIds) parameters.set('eventIDs', eventIds.join(','));
  if (startsAfter !== undefined) parameters.set('startsAfter', new Date(startsAfter).toISOString());
  if (startsBefore !== undefined) parameters.set('startsBefore', new Date(startsBefore).toISOString());
  if (cursor) parameters.set('cursor', cursor);
  return `https://api.sportsgameodds.com/v2/events?${parameters}`;
}

/** what a month's and a minute's allowance still hold, from /v2/account/usage */
export interface SgoBudget {
  eventsUsed: number;
  eventsLimit: number;
  eventsRemaining: number;
  requestsRemainingThisMinute: number;
}

export function parseSgoBudget(json: unknown): SgoBudget {
  type Window = Record<string, number | string | undefined>;
  const limits = (json as {data?: {rateLimits?: Record<string, Window | undefined>}} | null)?.data?.rateLimits;
  const month = limits?.['per-month'];
  const eventsUsed = month?.['current-entities'];
  const eventsLimit = month?.['max-entities'];
  // not knowing must never read as plenty
  if (typeof eventsUsed !== 'number' || typeof eventsLimit !== 'number') {
    throw new Error('SportsGameOdds usage: no monthly event count');
  }
  const minute = limits?.['per-minute'];
  const maximum = minute?.['max-requests'];
  const current = minute?.['current-requests'];
  return {
    eventsUsed,
    eventsLimit,
    eventsRemaining: Math.max(0, eventsLimit - eventsUsed),
    requestsRemainingThisMinute:
      typeof maximum === 'number' && typeof current === 'number' ? Math.max(0, maximum - current) : 0,
  };
}

export function createSgo({fetch, apiKey}: {fetch: FetchLike; apiKey: string}) {
  const headers = {'x-api-key': apiKey};
  return {
    async budget(): Promise<SgoBudget> {
      return parseSgoBudget(await fetchJson(fetch, 'https://api.sportsgameodds.com/v2/account/usage', headers));
    },
    /** one page; `events.length` is what it cost */
    async events(query: SgoQuery): Promise<{events: RawSgoEvent[]; nextCursor: string | null}> {
      const json = (await fetchJson(fetch, sgoEventsUrl(query), headers)) as {
        data?: RawSgoEvent[];
        nextCursor?: string;
      } | null;
      if (!Array.isArray(json?.data)) throw new Error('SportsGameOdds events: no data array');
      return {events: json.data, nextCursor: json.nextCursor ?? null};
    },
  };
}
