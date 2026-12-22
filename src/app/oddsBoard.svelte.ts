/* What the odds board shows, in order: the chosen tab (kept across launches). Featured is the week's boosted game, then
   the closest games of every league. A league has its live games first, then the rest by day. Finished and called-off
   games leave the board; their results are on the bets. */
import {persisted} from '../kit/persisted.svelte.ts';
import {closestGames, CLOSEST_GAMES_WITHIN_DAYS} from '../model/featured.ts';
import {LEAGUES, type Game, type League, type Market, type MarketKind} from '../model/types.ts';
import {serverNow} from './clock.svelte.ts';
import {dayKey, dayTitle} from './days.ts';
import {gameById, hub, marketsOfGame} from './hub.svelte.ts';
import {boostedGame, isOutOfChips, myWeek} from './mySeason.ts';

export const LEAGUE_NAMES: Record<League, string> = {
  nfl: 'NFL',
  nba: 'NBA',
  ncaaf: 'NCAAF',
  ncaab: 'NCAAB',
  mlb: 'MLB',
};

export type BoardTab = 'featured' | League;
export const BOARD_TABS: readonly BoardTab[] = ['featured', ...LEAGUES];
export const BOARD_TAB_NAMES: Record<BoardTab, string> = {featured: 'Featured', ...LEAGUE_NAMES};

const board = persisted('oddsBoard', 1, (saved) => {
  // the field was named when every tab was a league
  const tab = (saved as {league?: unknown} | null)?.league;
  return {league: BOARD_TABS.find((one) => one === tab) ?? BOARD_TABS[0]};
});
export const boardTab = (): BoardTab => board.value.league;
export function chooseBoardTab(tab: BoardTab) {
  board.value.league = tab;
}

export interface BoardSection {
  /** 'live', the day's date, 'boosted' or 'closest', for keys */
  id: string;
  title: string;
  note?: string;
  games: Game[];
}

/** the live copy of a game knows its state sooner than the board's */
const newestCopy = (game: Game) => gameById(game.id) ?? game;

function featuredSections(now: number): BoardSection[] | null {
  const boards = LEAGUES.flatMap((league) => hub.boards[league] ?? []);
  const hasEverything = boards.length === LEAGUES.length && hub.week !== undefined && hub.myBets !== null;
  // shown in parts, rows would move under the thumb as the rest arrives; offline it never does
  if (!boards.length || (!hasEverything && !hub.isOffline)) return null;
  const boosted = isOutOfChips() ? null : boostedGame();
  const games = boards.flatMap((one) => one.games.map(newestCopy)).filter((game) => game.id !== boosted?.id);
  const closest = closestGames(
    games,
    boards.flatMap((one) => one.markets),
    now,
  );
  const sections: BoardSection[] = [];
  if (boosted) {
    const note = myWeek()?.isGameBoostLeft === false ? 'Extra boost used' : undefined;
    sections.push({id: 'boosted', title: 'Boosted game', note, games: [boosted]});
  }
  if (closest.length) {
    const note = `Near even odds, next ${CLOSEST_GAMES_WITHIN_DAYS} days`;
    sections.push({id: 'closest', title: 'Closest games', note, games: closest});
  }
  return sections;
}

/** what I can still use on a bet this week; null while it loads, or with nothing left to bet */
export function extrasLeft(): string | null {
  const week = myWeek();
  if (!week || isOutOfChips()) return null;
  const {boostsLeft, allInsLeft} = week;
  const left = [
    boostsLeft > 0 && `${boostsLeft} ${boostsLeft === 1 ? 'boost' : 'boosts'}`,
    allInsLeft > 0 && 'your All In',
  ].filter(Boolean);
  return `${left.length ? left.join(' and ') : 'No boosts or All In'} left this week.`;
}

/** the tab's games by section; null while they load */
export function boardSections(tab: BoardTab, now = serverNow()): BoardSection[] | null {
  if (tab === 'featured') return featuredSections(now);
  const loaded = hub.boards[tab];
  if (!loaded) return null;
  const games = loaded.games.map(newestCopy).sort((a, b) => a.startsAt - b.startsAt);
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
