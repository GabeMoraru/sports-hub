/* The real feeds behind FeedSource: ESPN and SportsGameOdds (feeds/). */
import type {Game, League} from '../../src/model/types.ts';
import {
  isPropsReadCounted,
  PropsReadError,
  type FeedSource,
  type PropsAnswer,
  type PropsRequest,
} from './feedSource.ts';
import {
  createEspn,
  createSgo,
  matchSgoGame,
  parseSgoEvent,
  statsSoFar,
  type FetchLike,
  type RosterPlayer,
} from './feeds/index.ts';
import {FeedError} from './feeds/http.ts';
import {DAY, MINUTE} from './server.ts';

const americanDay = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'});
/** YYYYMMDD, as ESPN dates its games */
const espnDate = (at: number) => americanDay.format(at).replaceAll('-', '');

interface RealFeedsOptions {
  fetch: FetchLike;
  now: () => number;
  /** read when first needed: only the functions that read props are given the secret */
  sgoApiKey: () => string;
}

export function createRealFeeds({fetch, now, sgoApiKey}: RealFeedsOptions): FeedSource {
  const espn = createEspn({fetch, now});
  const rosters = new Map<string, {players: RosterPlayer[]; readAt: number}>();

  async function rosterOf(league: League, teamId: string): Promise<RosterPlayer[]> {
    const key = `${league}:${teamId}`;
    const known = rosters.get(key);
    if (known && now() - known.readAt < DAY) return known.players;
    const players = await espn.roster(league, teamId);
    rosters.set(key, {players, readAt: now()});
    return players;
  }
  const rostersOf = async ({league, home, away}: Game) =>
    (await Promise.all([rosterOf(league, home.id), rosterOf(league, away.id)])).flat();

  async function sgoProps({game, sgoEventId, gamesAround, maximumEvents}: PropsRequest): Promise<PropsAnswer> {
    const {league} = game;
    if (!isPropsReadCounted(league)) throw new Error(`${league} props come from ESPN`);
    // the free reads first: failing after the counted one would waste it
    await rostersOf(game).catch((error: unknown) => {
      throw new PropsReadError(error, 0);
    });
    const {events} = await createSgo({fetch, apiKey: sgoApiKey()})
      .events({
        league,
        maximumEvents,
        ...(sgoEventId
          ? {eventIds: [sgoEventId]}
          : {startsAfter: game.startsAt - 20 * MINUTE, startsBefore: game.startsAt + 20 * MINUTE}),
      })
      .catch((error: unknown) => {
        // an answer without events counts as one; one that never came may have cost everything asked for
        throw error instanceof FeedError ? new PropsReadError(error, 1) : error;
      });
    const games: PropsAnswer['games'] = [];
    for (const event of events) {
      const matched = matchSgoGame(league, event, gamesAround);
      if (!matched) continue;
      const roster = await rostersOf(matched).catch((error: unknown) => {
        console.error(`Reading the rosters of game ${matched.id} failed`, error);
        return null;
      });
      if (!roster) continue;
      const {markets} = parseSgoEvent(league, event, matched, roster, now());
      games.push({gameId: matched.id, sgoEventId: event.eventID ?? null, markets});
    }
    // SportsGameOdds counts an empty answer as one
    return {games, events: Math.max(1, events.length)};
  }

  return {
    scoreboard: (league, at) => espn.scoreboard(league, at === undefined ? undefined : espnDate(at)),
    gameOdds: (league, gameId) => espn.gameOdds(league, gameId),
    async props(request) {
      const {game} = request;
      if (game.league !== 'nba' && game.league !== 'mlb') return sgoProps(request);
      const markets = await espn.props(game.league, game.id, await rostersOf(game));
      return {games: [{gameId: game.id, sgoEventId: null, markets}], events: 0};
    },
    plays: (league, gameId) => espn.plays(league, gameId),
    situation: async ({league, id}) => (league === 'nba' ? espn.basketballSituation(id) : null),
    playerStats: async ({league, id}, playerIds) => statsSoFar(league, await espn.boxScore(league, id), playerIds),
    async boxScore(game, playerIds) {
      const {isFinal, players} = await espn.boxScore(game.league, game.id);
      if (!isFinal) return null;
      const isFootball = game.league === 'nfl' || game.league === 'ncaaf';
      // football lists only players with a statistic: who else played is in the game's rosters
      if (!isFootball || playerIds.every((id) => players[id])) return {players};
      const teams = [game.home.id, game.away.id];
      const played = await Promise.all(teams.map((teamId) => espn.played(game.league, game.id, teamId)));
      // a void is final: a roster that is not filled in yet must not make one
      if (played.some((ids) => !ids.length)) return {players, didNotPlay: null};
      const hasPlayed = new Set([...Object.keys(players), ...played.flat()]);
      return {players, didNotPlay: playerIds.filter((id) => !hasPlayed.has(id))};
    },
  };
}
