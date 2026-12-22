/* What the odds board shows, in order: the chosen league (kept across launches), its live games first, then the rest by
   day. Finished and called-off games leave the board; their results are on the bets. */
import {persisted} from '../kit/persisted.svelte.ts';
import {LEAGUES, type Game, type League, type Market, type MarketKind} from '../model/types.ts';
import {serverNow} from './clock.svelte.ts';
import {dayKey, dayTitle} from './days.ts';
import {gameById, hub, marketsOfGame} from './hub.svelte.ts';

export const LEAGUE_NAMES: Record<League, string> = {
  nfl: 'NFL',
  nba: 'NBA',
  ncaaf: 'NCAAF',
  ncaab: 'NCAAB',
  mlb: 'MLB',
};

const board = persisted('oddsBoard', 1, (saved) => {
  const league = (saved as {league?: unknown} | null)?.league;
  return {league: LEAGUES.find((one) => one === league) ?? LEAGUES[0]};
});
export const boardLeague = (): League => board.value.league;
export function chooseLeague(league: League) {
  board.value.league = league;
}

export interface BoardSection {
  /** 'live' or the day's date, for keys */
  id: string;
  title: string;
  games: Game[];
}

/** the league's board by section; null while it loads */
export function boardSections(league: League, now = serverNow()): BoardSection[] | null {
  const loaded = hub.boards[league];
  if (!loaded) return null;
  // the live copy of a game knows its state sooner than the board's
  const games = loaded.games.map((game) => gameById(game.id) ?? game).sort((a, b) => a.startsAt - b.startsAt);
  const sections: BoardSection[] = [];
  const live = games.filter((game) => game.state === 'live');
  if (live.length) sections.push({id: 'live', title: 'Live now', games: live});
  for (const game of games) {
    if (game.state !== 'scheduled') continue;
    const id = dayKey(game.startsAt);
    const title = dayTitle(game.startsAt, now);
    const day = sections.find((section) => section.id === id);
    if (day) day.games.push(game);
    else sections.push({id, title, games: [game]});
  }
  return sections;
}

/** the game's line of this kind that is on offer now: the live one once it has started, never the closed pregame one */
export function boardMarket(game: Game, kind: MarketKind): Market | null {
  const phase = game.state === 'live' ? 'live' : 'pregame';
  return (
    marketsOfGame(game.id).find(
      (market) => market.kind === kind && market.phase === phase && market.status !== 'closed',
    ) ?? null
  );
}
