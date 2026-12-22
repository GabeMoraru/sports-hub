/* A sports world for the season's rehearsal: every game of it written beforehand, told by feeds that behave as ESPN's do
   (a scoreboard by day, a live price that follows a score some seconds late), and a clock the script turns. */
import type {PlayerLine} from '../../src/model/settlement.ts';
import type {Game, GameState, League, Market, MarketKind, PropStat} from '../../src/model/types.ts';
import type {Play} from '../src/feeds/index.ts';
import type {FeedSource} from '../src/feedSource.ts';
import {DAY, HOUR, MINUTE, SECOND} from '../src/server.ts';

/** the same season every run (mulberry32) */
export function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low: number, high: number) => low + Math.floor(next() * (high - low + 1));
  return {next, between, pick: <Item>(items: readonly Item[]) => items[between(0, items.length - 1)]};
}
export type Random = ReturnType<typeof createRandom>;

interface Score {
  at: number;
  side: 'home' | 'away';
  points: number;
}
export interface ScriptedGame {
  id: string;
  league: League;
  startsAt: number;
  endsAt: number;
  scores: Score[];
  /** the home team's spread and the total before the start */
  spread: number;
  total: number;
  players: Record<string, PlayerLine>;
  /** what went wrong, if anything: the state the feed gives from a moment on, whatever the script says */
  trouble?: {from: number; until: number; state: GameState};
  /** the league changes the score or a statistic at this moment */
  correction?: {at: number; homePoints: number; points: number};
}

const newYorkDay = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'});
/** ESPN's scoreboard turns to the next day some hours into the night */
const dayOf = (at: number) => newYorkDay.format(at - 5 * HOUR);
const isFootball = (league: League) => league === 'nfl' || league === 'ncaaf';
/** football's scoreboard is a week's: Tuesday to Monday */
const footballWeekOf = (at: number) => Math.floor((at - 5 * HOUR - 5 * DAY - 4 * HOUR) / (7 * DAY));
/** the line follows a score this much later (measured: 14 to 19 seconds) */
const LINE_REACTION = 16 * SECOND;

const team = (id: number) => ({
  id: String(id),
  abbreviation: 'T' + id,
  name: 'Team ' + id,
  color: '#112233',
  alternateColor: '#ffffff',
  logoUrl: '',
});

export class World {
  now: number;
  games = new Map<string, ScriptedGame>();
  /** between these moments no feed answers */
  outages: {from: number; until: number}[] = [];
  reads = 0;

  constructor(now: number) {
    this.now = now;
  }

  scoreOf(game: ScriptedGame, at: number) {
    const points = (side: Score['side']) =>
      game.scores.filter((score) => score.side === side && score.at <= at).reduce((sum, one) => sum + one.points, 0);
    const corrected = game.correction && at >= game.correction.at ? game.correction.homePoints : 0;
    return {home: points('home') + corrected, away: points('away')};
  }

  gameAt(game: ScriptedGame, at = this.now): Game {
    const {trouble} = game;
    const inTrouble = trouble && at >= trouble.from && at < trouble.until;
    const byScript: GameState = at < game.startsAt ? 'scheduled' : at < game.endsAt ? 'live' : 'final';
    const state = inTrouble ? trouble.state : byScript;
    // a game that stands still keeps the score it had
    const score = this.scoreOf(game, inTrouble ? Math.min(at, trouble.from) : at);
    const isPlayed = state === 'live' || state === 'final';
    const number = Number(game.id) * 2;
    return {
      id: game.id,
      league: game.league,
      startsAt: game.startsAt,
      state,
      home: team(number),
      away: team(number + 1),
      homeScore: isPlayed ? score.home : null,
      awayScore: isPlayed ? score.away : null,
      clockLabel: state === 'live' ? `${Math.floor((at - game.startsAt) / MINUTE)}'` : state === 'final' ? 'Final' : '',
    };
  }

  private market(game: ScriptedGame, kind: MarketKind, isLive: boolean, line: number | null, prices: number[]): Market {
    const id = `${game.id}:${kind}${isLive ? ':live' : ''}`;
    const sides = kind === 'total' ? (['over', 'under'] as const) : (['home', 'away'] as const);
    return {
      id,
      gameId: game.id,
      kind,
      phase: isLive ? 'live' : 'pregame',
      // the book locks for a while after a score
      status: isLive && game.scores.some(({at}) => this.now >= at && this.now < at + 8 * SECOND) ? 'suspended' : 'open',
      selections: sides.map((side, index) => ({
        id: `${id}:${side}`,
        side,
        line: line === null ? null : kind === 'spread' && index === 1 ? -line : line,
        price: prices[index],
      })),
      prop: null,
      checkedAt: this.now,
      movedAt: this.now,
    };
  }

  private lines(game: ScriptedGame): Market[] {
    const {state} = this.gameAt(game);
    if (state !== 'scheduled' && state !== 'live') return [];
    if (state === 'scheduled') {
      const drift = -110 - (Math.floor(this.now / HOUR) % 3);
      return [
        this.market(game, 'spread', false, game.spread, [drift, -110]),
        this.market(game, 'total', false, game.total, [-110, -110]),
        this.market(game, 'moneyline', false, null, game.spread < 0 ? [-160, 140] : [140, -160]),
      ];
    }
    const seen = this.scoreOf(game, this.now - LINE_REACTION);
    const left = Math.max(0, (game.endsAt - this.now) / (game.endsAt - game.startsAt));
    const lead = seen.home - seen.away;
    return [
      this.market(game, 'spread', true, Math.round(game.spread * left - lead) - 0.5, [-115, -105]),
      this.market(game, 'total', true, Math.round(seen.home + seen.away + game.total * left) + 0.5, [-110, -110]),
    ];
  }

  private propsOf(game: ScriptedGame): Market[] {
    return Object.entries(game.players).map(([playerId], index) => {
      const stat: PropStat = 'points';
      const line = 14.5 + index * 5;
      const id = `${game.id}:playerProp:${playerId}:${stat}:${line}`;
      return {
        id,
        gameId: game.id,
        kind: 'playerProp',
        phase: 'pregame',
        status: 'open',
        selections: [
          {id: id + ':over', side: 'over', line, price: -115},
          {id: id + ':under', side: 'under', line, price: -105},
        ],
        prop: {playerId, playerName: 'Player ' + playerId, teamId: String(Number(game.id) * 2), stat},
        checkedAt: this.now,
        movedAt: this.now,
      };
    });
  }

  private answer() {
    this.reads++;
    if (this.outages.some(({from, until}) => this.now >= from && this.now < until)) throw new Error('the feed is down');
  }
  private game(id: string): ScriptedGame {
    const game = this.games.get(id);
    if (!game) throw new Error('no such game: ' + id);
    return game;
  }

  readonly feeds: FeedSource = {
    scoreboard: async (league, at) => {
      this.answer();
      const isAsked = ({startsAt}: ScriptedGame) => {
        // a date asked for is that calendar day; without one it is today, or this week for football
        if (at !== undefined) return newYorkDay.format(startsAt) === newYorkDay.format(at);
        if (isFootball(league)) return footballWeekOf(startsAt) === footballWeekOf(this.now);
        return newYorkDay.format(startsAt) === dayOf(this.now);
      };
      return [...this.games.values()]
        .filter((game) => game.league === league && isAsked(game))
        .map((game) => this.gameAt(game));
    },
    gameOdds: async (_league, gameId) => {
      this.answer();
      return this.lines(this.game(gameId));
    },
    props: async ({game}) => {
      this.answer();
      return {games: [{gameId: game.id, sgoEventId: null, markets: this.propsOf(this.game(game.id))}], events: 0};
    },
    plays: async (_league, gameId) => {
      this.answer();
      return this.game(gameId)
        .scores.filter(({at}) => at <= this.now - 35 * SECOND)
        .map(({at}): Play => ({isScoring: true, at}) as Play);
    },
    playerStats: async () => {
      this.answer();
      return {};
    },
    situation: async () => {
      this.answer();
      return null;
    },
    boxScore: async ({id}) => {
      this.answer();
      const game = this.game(id);
      // the box score is final some minutes after the score
      if (this.now < game.endsAt + 4 * MINUTE) return null;
      const extra = game.correction && this.now >= game.correction.at ? game.correction.points : 0;
      const players = Object.entries(game.players).map(([playerId, line]) => [
        playerId,
        {...line, stats: {points: (line.stats.points ?? 0) + extra}},
      ]);
      return {players: Object.fromEntries(players) as Record<string, PlayerLine>};
    },
  };
}

/** a week of games from its Tuesday 6:00: basketball on Wednesday, football on Thursday, both on Saturday, football on Sunday and Monday */
export function writeWeek(world: World, random: Random, weekNumber: number, opensAt: number): ScriptedGame[] {
  const at = (days: number, hoursAfterSix: number) => opensAt + days * DAY + hoursAfterSix * HOUR;
  const slate: [League, number][] = [
    ['nba', at(1, 13)],
    ['nfl', at(2, 14.25)],
    ['ncaaf', at(4, 9.5)],
    ['ncaab', at(4, 13)],
    ['nfl', at(5, 7)],
    ['nfl', at(5, 14.5)],
    ['nfl', at(6, 14.25)],
  ];
  return slate.map(([league, startsAt], index) => {
    const isHoops = league === 'nba' || league === 'ncaab';
    const endsAt = startsAt + (isHoops ? 2.4 : 3.2) * HOUR;
    const scores = Array.from({length: isHoops ? 60 : random.between(5, 11)}, (): Score => ({
      at: startsAt + Math.floor(random.next() * (endsAt - startsAt - MINUTE)),
      side: random.next() < 0.53 ? 'home' : 'away',
      points: isHoops ? random.pick([2, 2, 3]) : random.pick([3, 7, 7]),
    })).sort((a, b) => a.at - b.at);
    const id = String(1000 + weekNumber * 100 + index);
    const players =
      league === 'nba'
        ? {
            [id + '1']: {played: true, stats: {points: random.between(5, 30)}},
            [id + '2']: {played: random.next() > 0.2, stats: {points: random.between(5, 35)}},
          }
        : {};
    const game: ScriptedGame = {
      id,
      league,
      startsAt,
      endsAt,
      scores,
      // whole numbers now and then, so that some bets push
      spread: random.pick([-7, -3.5, -3, 2.5, 3, 6.5]),
      total: isHoops ? 140.5 : random.pick([41, 44.5, 47]),
      players,
    };
    world.games.set(id, game);
    return game;
  });
}
