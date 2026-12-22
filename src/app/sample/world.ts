/* The sample games and their markets, built from the slate. Prices are picked from a book's usual ladder, never
   computed: the odds rules live in src/model/. */
import type {
  Game,
  Market,
  MarketKind,
  PlayerStats,
  PropStat,
  Selection,
  SelectionSide,
  Team,
} from '../../model/types.ts';
import type {Random} from './random.ts';
import {PLAYERS, SITUATIONS, SLATE} from './slate.ts';
import type {GameRow, TeamRow} from './slate.ts';

export const MINUTE = 60_000;
const HALF_HOUR = 30 * MINUTE;
/** a start time as real games have them: never 6:52. Down, so a game being played has been on long enough for its clock. */
export const onTheHalfHour = (at: number) => Math.floor(at / HALF_HOUR) * HALF_HOUR;
/** the prices a two-way line moves between */
export const LADDER = [-135, -130, -125, -120, -115, -112, -110, -108, -105, 100] as const;

export interface SampleWorld {
  games: Map<string, Game>;
  markets: Map<string, Market>;
  /** the numbers so far of the players with props, in the games being played: by game, then by player */
  players: Record<string, Record<string, PlayerStats>>;
  /** the scores of a game that is not left to chance: at which of its ticks, whose, how many (a scenario's) */
  script?: Record<string, {tick: number; side: 'home' | 'away'; points: number}[]>;
}

const team = (league: string, [abbreviation, name, color, alternateColor]: TeamRow): Team => ({
  id: `${league}-${abbreviation.toLowerCase()}`,
  abbreviation,
  name,
  color,
  alternateColor,
  logoUrl: '',
});

export const gameIdOf = (row: Pick<GameRow, 'league' | 'away' | 'home'>) =>
  `${row.league}-${row.away[0]}-${row.home[0]}`.toLowerCase();

function selection(marketId: string, side: SelectionSide, line: number | null, price: number): Selection {
  return {id: `${marketId}:${side}`, side, line, price};
}

export function buildWorld(now: number, random: Random): SampleWorld {
  const games = new Map<string, Game>();
  const markets = new Map<string, Market>();
  const players: SampleWorld['players'] = {};
  const add = (
    gameId: string,
    kind: MarketKind,
    live: boolean,
    selections: [SelectionSide, number | null, number][],
    prop: Market['prop'] = null,
  ) => {
    const base = prop
      ? `${gameId}:playerProp:${prop.playerId}:${prop.stat}:${selections[0][1] ?? 0}`
      : `${gameId}:${kind}`;
    const id = live ? `${base}:live` : base;
    markets.set(id, {
      id,
      gameId,
      kind,
      phase: live ? 'live' : 'pregame',
      status: 'open',
      selections: selections.map(([side, line, price]) => selection(id, side, line, price)),
      prop,
      checkedAt: now,
      movedAt: now - random.whole(1, 90) * MINUTE,
    });
  };

  for (const row of SLATE) {
    const id = gameIdOf(row);
    games.set(id, {
      id,
      league: row.league,
      startsAt: onTheHalfHour(now + row.startsInMinutes * MINUTE),
      state: row.state,
      home: team(row.league, row.home),
      away: team(row.league, row.away),
      awayScore: row.score?.[0] ?? null,
      homeScore: row.score?.[1] ?? null,
      clockLabel: row.clock,
      ...(SITUATIONS[id] ? {situation: {...SITUATIONS[id]}} : {}),
    });
    for (const live of row.state === 'live' ? [false, true] : [false]) {
      const price = () => random.pick(LADDER);
      add(id, 'moneyline', live, [
        ['away', null, row.moneyline[0]],
        ['home', null, row.moneyline[1]],
      ]);
      add(id, 'spread', live, [
        ['away', -row.spread, price()],
        ['home', row.spread, price()],
      ]);
      // a live total has already moved with the scoring
      const total = live ? row.total + random.whole(-3, 3) : row.total;
      add(id, 'total', live, [
        ['over', total, price()],
        ['under', total, price()],
      ]);
    }
    for (const [abbreviation, playerName, stat, line, over, soFar] of PLAYERS) {
      const side = [row.away[0], row.home[0]].indexOf(abbreviation);
      if (side < 0) continue;
      const teamId = `${row.league}-${abbreviation.toLowerCase()}`;
      const prop = {
        playerId: playerName.toLowerCase().replace(/ /g, '-'),
        playerName,
        teamId,
        stat: stat as PropStat,
      };
      if (row.state === 'live') ((players[id] ??= {})[prop.playerId] ??= {})[prop.stat] = soFar ?? 0;
      add(
        id,
        'playerProp',
        false,
        line === null
          ? [['yes', null, over]]
          : [
              ['over', line, over],
              ['under', line, random.pick(LADDER)],
            ],
        prop,
      );
    }
  }
  return {games, markets, players};
}
