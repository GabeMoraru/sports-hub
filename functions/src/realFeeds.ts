/* The real feeds behind FeedSource: ESPN and SportsGameOdds (feeds/). */
import type {PlayerLine} from '../../src/model/settlement.ts';
import type {Game, League} from '../../src/model/types.ts';
import {isPropsReadCounted, type FeedSource, type PropsAnswer, type PropsRequest} from './feedSource.ts';
import {createEspn, createSgo, matchSgoGame, parseSgoEvent, type FetchLike, type RosterPlayer} from './feeds/index.ts';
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
    const {events} = await createSgo({fetch, apiKey: sgoApiKey()}).events({
      league,
      maximumEvents,
      ...(sgoEventId
        ? {eventIds: [sgoEventId]}
        : {startsAfter: game.startsAt - 20 * MINUTE, startsBefore: game.startsAt + 20 * MINUTE}),
    });
    const games: PropsAnswer['games'] = [];
    for (const event of events) {
      const matched = matchSgoGame(league, event, gamesAround);
      if (!matched) continue;
      const {markets} = parseSgoEvent(league, event, matched, await rostersOf(matched), now());
      games.push({gameId: matched.id, sgoEventId: event.eventID ?? null, markets});
    }
    return {games, events: events.length};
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
    async boxScore(game, playerIds) {
      const {isFinal, players} = await espn.boxScore(game.league, game.id);
      if (!isFinal) return null;
      const lines: Record<string, PlayerLine> = {};
      for (const [id, {played, stats}] of Object.entries(players)) lines[id] = {didPlay: played, stats};
      // football lists only players with a statistic: the others are in the game's roster, played or not
      const isFootball = game.league === 'nfl' || game.league === 'ncaaf';
      const unlisted = playerIds.filter((id) => !lines[id]);
      if (isFootball && unlisted.length) {
        const teams = [game.home.id, game.away.id];
        const absent = await Promise.all(teams.map((teamId) => espn.didNotPlay(game.league, game.id, teamId)));
        const didNotPlay = new Set(absent.flat());
        for (const id of unlisted) lines[id] = {didPlay: !didNotPlay.has(id), stats: {}};
      }
      return lines;
    },
  };
}
