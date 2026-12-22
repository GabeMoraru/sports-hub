/* ESPN's event summary (and, for football, the event roster) to what props are settled on. */
import type {PlayerLine} from '../../../src/model/settlement.ts';
import type {League, PlayerStats, PropStat} from '../../../src/model/types.ts';

export type PlayerBoxScore = PlayerLine;
export interface BoxScore {
  isFinal: boolean;
  /** by ESPN athlete id. A football player with no statistic at all is not listed: see parsePlayed. */
  players: Record<string, PlayerBoxScore>;
}

interface RawStatGroup {
  type?: string;
  keys?: string[];
  athletes?: {
    athlete?: {id?: string};
    didNotPlay?: boolean;
    stats?: string[];
    /** baseball: in the lineup at the first pitch, and still in the game */
    starter?: boolean;
    active?: boolean;
  }[];
}
interface RawSummary {
  header?: {competitions?: {status?: {type?: {completed?: boolean}}}[]};
  boxscore?: {players?: {statistics?: RawStatGroup[]}[]};
  plays?: {
    type?: {type?: string};
    alternativeType?: {type?: string};
    participants?: {type?: string; athlete?: {id?: string}}[];
  }[];
}

const HIT_BASES: Record<string, number> = {single: 1, double: 2, triple: 3, 'home-run': 4};
const FOOTBALL_SCORING_KEYS = [
  'rushingTouchdowns',
  'receivingTouchdowns',
  'kickReturnTouchdowns',
  'puntReturnTouchdowns',
];
const FOOTBALL_STATS: PropStat[] = [
  'passingYards',
  'passingTouchdowns',
  'rushingYards',
  'receivingYards',
  'receptions',
];

/** a column's value; "8-15" (made-attempted) reads as made */
function column(raw: Record<string, string>, key: string): number | null {
  const value = raw[key];
  if (value === undefined) return null;
  const number = Number(value.match(/^-?\d+(\.\d+)?/)?.[0] ?? NaN);
  return Number.isFinite(number) ? number : null;
}

/** every athlete's columns, all of a sport's stat groups merged; a pitcher's columns are prefixed "pitching." */
function athleteColumns(summary: RawSummary): Map<string, {played: boolean; columns: Record<string, string>}> {
  const athletes = new Map<string, {played: boolean; columns: Record<string, string>}>();
  for (const team of summary.boxscore?.players ?? []) {
    for (const group of team.statistics ?? []) {
      for (const {athlete, didNotPlay, stats = []} of group.athletes ?? []) {
        if (!athlete?.id) continue;
        const entry = athletes.get(athlete.id) ?? {played: false, columns: {}};
        entry.played ||= !didNotPlay && stats.length > 0;
        const prefix = group.type === 'pitching' ? 'pitching.' : '';
        group.keys?.forEach((key, i) => {
          const value = stats[i];
          if (value !== undefined) entry.columns[prefix + key] = value;
        });
        athletes.set(athlete.id, entry);
      }
    }
  }
  return athletes;
}

/** total bases by batter, from the plays: the box score has hits and home runs but not doubles or triples */
function hitsFromPlays(summary: RawSummary): Map<string, {hits: number; bases: number}> {
  const batters = new Map<string, {hits: number; bases: number}>();
  for (const play of summary.plays ?? []) {
    if (play.type?.type !== 'play-result') continue;
    const bases = HIT_BASES[play.alternativeType?.type ?? ''];
    const batter = play.participants?.find((p) => p.type === 'batter')?.athlete?.id;
    if (!bases || !batter) continue;
    const entry = batters.get(batter) ?? {hits: 0, bases: 0};
    batters.set(batter, {hits: entry.hits + 1, bases: entry.bases + bases});
  }
  return batters;
}

type Lineup = Pick<PlayerLine, 'isStarter' | 'isOut'>;
/** Who started a baseball game and who was taken out of it. A void is final, so a team is only believed when it adds up:
    nine batters and one pitcher who started, nine batters and a pitcher left at the end. */
function readLineups(summary: RawSummary): Map<string, Lineup> {
  const lineups = new Map<string, Lineup>();
  for (const {statistics = []} of summary.boxscore?.players ?? []) {
    const batters = statistics.find(({type}) => type === 'batting')?.athletes ?? [];
    const pitchers = statistics.find(({type}) => type === 'pitching')?.athletes ?? [];
    const starting = (some: typeof batters) => some.filter(({starter}) => starter === true).length;
    const staying = (some: typeof batters) => some.filter(({active}) => active === true).length;
    const knowsStarters = starting(batters) === 9 && starting(pitchers) === 1;
    const knowsWhoLeft = staying(batters) === 9 && staying(pitchers) > 0;
    // someone who both bats and pitches is in both lists: once is enough to have started, or to be still in the game
    for (const {athlete, starter, active} of [...batters, ...pitchers]) {
      if (!athlete?.id) continue;
      const known = lineups.get(athlete.id);
      lineups.set(athlete.id, {
        ...(knowsStarters ? {isStarter: starter === true || !!known?.isStarter} : {}),
        ...(knowsWhoLeft ? {isOut: active === false && known?.isOut !== false} : {}),
      });
    }
  }
  return lineups;
}

export function parseBoxScore(league: League, json: unknown): BoxScore {
  const summary = json as RawSummary | null;
  if (!summary?.boxscore) throw new Error(`ESPN ${league} summary: no boxscore`);
  const fromPlays = league === 'mlb' ? hitsFromPlays(summary) : null;
  const lineups = league === 'mlb' ? readLineups(summary) : null;
  const players: BoxScore['players'] = {};
  for (const [id, {played, columns}] of athleteColumns(summary)) {
    const stats: PlayerBoxScore['stats'] = {};
    const set = (stat: PropStat, value: number | null) => {
      if (played && value !== null) stats[stat] = value;
    };
    const sum = (keys: string[]) => keys.reduce((total, key) => total + (column(columns, key) ?? 0), 0);
    if (league === 'nba' || league === 'ncaab') {
      const points = column(columns, 'points');
      const rebounds = column(columns, 'rebounds');
      const assists = column(columns, 'assists');
      set('points', points);
      set('rebounds', rebounds);
      set('assists', assists);
      set('threes', column(columns, 'threePointFieldGoalsMade-threePointFieldGoalsAttempted'));
      if (points !== null && rebounds !== null && assists !== null) {
        set('pointsReboundsAssists', points + rebounds + assists);
      }
    } else if (league === 'nfl' || league === 'ncaaf') {
      // listed anywhere means he played: what he has no column for, he did none of
      for (const stat of FOOTBALL_STATS) set(stat, column(columns, stat) ?? 0);
      // an interception return shows under both defense and interceptions: count it once
      const defense = Math.max(
        column(columns, 'defensiveTouchdowns') ?? 0,
        column(columns, 'interceptionTouchdowns') ?? 0,
      );
      set('anytimeTouchdown', sum(FOOTBALL_SCORING_KEYS) + defense);
    } else {
      set('strikeouts', column(columns, 'pitching.strikeouts'));
      const hits = column(columns, 'hits');
      set('hits', hits);
      set('homeRuns', column(columns, 'homeRuns'));
      const counted = fromPlays?.get(id) ?? {hits: 0, bases: 0};
      // only when the plays account for every hit the box score shows
      if (hits !== null && counted.hits === hits) set('totalBases', counted.bases);
    }
    players[id] = {played, stats, ...lineups?.get(id)};
  }
  const isFinal = summary.header?.competitions?.[0]?.status?.type?.completed === true;
  return {isFinal, players};
}

const NO_FOOTBALL_STATS: PlayerStats = Object.fromEntries(
  [...FOOTBALL_STATS, 'anytimeTouchdown' as const].map((stat) => [stat, 0]),
);
/** these players' numbers while the game is on. Football lists a player with his first statistic: until then he has none. */
export function statsSoFar(
  league: League,
  {players}: BoxScore,
  playerIds: readonly string[],
): Record<string, PlayerStats> {
  const isFootball = league === 'nfl' || league === 'ncaaf';
  const found: Record<string, PlayerStats> = {};
  for (const id of playerIds) {
    if (players[id]?.played) found[id] = players[id].stats;
    else if (isFootball && Object.keys(players).length) found[id] = NO_FOOTBALL_STATS;
  }
  return found;
}

interface RawRosterEntry {
  playerId?: number;
  didNotPlay?: boolean;
  valid?: boolean;
  statistics?: unknown;
}
/** The core API's event roster for one team: athlete ids who played. College rosters list the whole squad and never say
    `didNotPlay`, and the NFL's leave out whoever was not with the team, so only a sign of having played counts: `valid`
    (college: a starter) or statistics. */
export function parsePlayed(json: unknown): string[] {
  const entries = (json as {entries?: RawRosterEntry[]} | null)?.entries;
  if (!Array.isArray(entries)) throw new Error('ESPN event roster: no entries array');
  return entries.flatMap(({playerId, didNotPlay, valid, statistics}) =>
    playerId && !didNotPlay && (valid || statistics) ? [String(playerId)] : [],
  );
}
