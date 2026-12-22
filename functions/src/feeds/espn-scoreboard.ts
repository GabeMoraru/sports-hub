/* ESPN's scoreboard to Game[]. */
import type {Game, GameState, League, Team} from '../../../src/model/types.ts';
import {parseSituation} from './espn-situation.ts';

export interface RawCompetitor {
  homeAway?: string;
  score?: string;
  team?: {
    id?: string;
    abbreviation?: string;
    displayName?: string;
    location?: string;
    color?: string;
    alternateColor?: string;
    logo?: string;
  };
}
interface RawStatus {
  period?: number;
  displayClock?: string;
  type?: {name?: string; state?: string; completed?: boolean; shortDetail?: string};
}
interface RawEvent {
  id?: string;
  date?: string;
  competitions?: {competitors?: RawCompetitor[]; status?: RawStatus; situation?: unknown}[];
  status?: RawStatus;
}

function gameState(status: RawStatus): GameState {
  const {name = '', state, completed} = status.type ?? {};
  if (name === 'STATUS_CANCELED') return 'canceled';
  if (name === 'STATUS_POSTPONED' || name === 'STATUS_SUSPENDED') return 'postponed';
  if (state === 'pre') return 'scheduled';
  if (state === 'in') return 'live';
  // "post" without being completed is a game that was called off some other way
  return completed ? 'final' : 'postponed';
}

/** Rain ends a few baseball games a year after five to eight innings. The inning and the label must agree: a short game
    voids bets, for good. A game stopped during the ninth reads as any other. */
const isShortened = (league: League, state: GameState, {period = 0, type}: RawStatus) =>
  league === 'mlb' && state === 'final' && period >= 5 && period <= 8 && type?.shortDetail === `Final/${period}`;

function periodName(league: League, period: number): string {
  const regulation = league === 'ncaab' ? 2 : 4;
  if (period > regulation) return period === regulation + 1 ? 'OT' : `${period - regulation}OT`;
  return league === 'ncaab' ? `H${period}` : `Q${period}`;
}

function clockLabel(league: League, state: GameState, status: RawStatus): string {
  const {name = '', shortDetail = ''} = status.type ?? {};
  if (state === 'scheduled') return '';
  if (state === 'postponed') return 'Postponed';
  if (state === 'canceled') return 'Canceled';
  if (state === 'final') return shortDetail || 'Final';
  if (name === 'STATUS_HALFTIME') return 'Halftime';
  // baseball ("Top 3rd") and delays already read as fans say them
  if (league === 'mlb' || !status.period || name.includes('DELAY')) return shortDetail;
  if (name === 'STATUS_END_PERIOD') return `End ${periodName(league, status.period)}`;
  return `${periodName(league, status.period)} ${status.displayClock ?? ''}`.trim();
}

function color(value: string | undefined, fallback: string): string {
  return value && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : fallback;
}

function team(competitor: RawCompetitor): Team | null {
  const raw = competitor.team;
  if (!raw?.id || !raw.displayName) return null;
  return {
    id: raw.id,
    abbreviation: raw.abbreviation ?? '',
    name: raw.displayName,
    location: raw.location ?? '',
    color: color(raw.color, '#3a3f4b'),
    alternateColor: color(raw.alternateColor, '#ffffff'),
    logoUrl: raw.logo ?? '',
  };
}

export function parseScoreboard(league: League, json: unknown): Game[] {
  const events = (json as {events?: RawEvent[]} | null)?.events;
  if (!Array.isArray(events)) throw new Error(`ESPN ${league} scoreboard: no events array`);
  return events.flatMap((event) => {
    const competition = event.competitions?.[0];
    const home = competition?.competitors?.find((c) => c.homeAway === 'home');
    const away = competition?.competitors?.find((c) => c.homeAway === 'away');
    const homeTeam = home && team(home);
    const awayTeam = away && team(away);
    const startsAt = Date.parse(event.date ?? '');
    const status = competition?.status ?? event.status;
    if (!event.id || !homeTeam || !awayTeam || !status || Number.isNaN(startsAt)) return [];
    const state = gameState(status);
    const hasScore = state === 'live' || state === 'final';
    const score = (c: RawCompetitor) => (hasScore && c.score ? Number(c.score) : null);
    const game: Game = {
      id: event.id,
      league,
      startsAt,
      state,
      home: homeTeam,
      away: awayTeam,
      homeScore: score(home),
      awayScore: score(away),
      clockLabel: clockLabel(league, state, status),
      ...(isShortened(league, state, status) ? {isShortened: true} : {}),
    };
    const situation = parseSituation(league, competition?.situation, game);
    return [situation ? {...game, situation} : game];
  });
}
