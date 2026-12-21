/* What the arena shows of a game, and which change of score is a moment. Only what the game's data says: no guess at who
   has the ball. Baseball's clock ("Top 5th") does say who is at bat. */
import {dayKey} from '../../../app/days.ts';
import type {Game} from '../../../model/types.ts';
import type {ArenaTeam, ArenaView, ScoreMoment, Side} from '../../scenes/arenaBoard.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const teamOf = ({abbreviation, color, alternateColor}: Game['home']): ArenaTeam => ({
  abbreviation: abbreviation.slice(0, 4),
  color,
  alternateColor,
});
export const startTime = (at: number) =>
  new Date(at).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'}).replace(/\s/g, ' ');

function startDay(at: number, now: number): string {
  if (at < now || dayKey(at) === dayKey(now)) return 'Today';
  const isSoon = at - now < 6 * DAY_MS;
  return new Date(at).toLocaleDateString('en-US', isSoon ? {weekday: 'short'} : {month: 'short', day: 'numeric'});
}

/** the clock without its small words: "Halftime" to "Half", "Q3 4:12" to "Q3" */
function shortClock(label: string): string {
  if (label === 'Halftime') return 'Half';
  return label.split(/[ ,/]/)[0] ?? '';
}
const HEADLINES: Partial<Record<Game['state'], string>> = {postponed: 'POSTPONED', canceled: 'CANCELED'};
/** a clock that stands still on purpose */
const RESTING = /halftime|^end |^mid |delay|suspended/i;

export function arenaViewOf(game: Game, now: number): ArenaView {
  const isAhead = game.state === 'scheduled';
  const label = isAhead ? startDay(game.startsAt, now) : HEADLINES[game.state] ? '' : game.clockLabel;
  const half = game.league === 'mlb' && game.state === 'live' ? /^(top|bot)/i.exec(game.clockLabel) : null;
  return {
    league: game.league,
    state: game.state,
    away: teamOf(game.away),
    home: teamOf(game.home),
    awayScore: game.awayScore,
    homeScore: game.homeScore,
    label,
    shortLabel: isAhead ? label : shortClock(label),
    headline: HEADLINES[game.state] ?? (isAhead ? startTime(game.startsAt).toUpperCase() : null),
    isResting: game.state === 'live' && RESTING.test(game.clockLabel),
    batting: half ? (half[1].toLowerCase() === 'top' ? 'away' : 'home') : null,
  };
}

type Scores = Pick<ArenaView, 'league' | 'state' | 'homeScore' | 'awayScore'>;
/** Points one team added since the last look, or null: a correction, both at once, or nothing. Every score in football
    and baseball is big; in basketball only the basket that takes the lead is. */
export function momentBetween(before: Scores, after: Scores): (ScoreMoment & {isBig: boolean}) | null {
  if (before.state !== 'live' || after.state !== 'live') return null;
  const home = (after.homeScore ?? 0) - (before.homeScore ?? 0);
  const away = (after.awayScore ?? 0) - (before.awayScore ?? 0);
  if (home < 0 || away < 0 || home > 0 === away > 0) return null;
  const side: Side = home > 0 ? 'home' : 'away';
  const leadOf = ({homeScore, awayScore}: Scores) => ((homeScore ?? 0) - (awayScore ?? 0)) * (side === 'home' ? 1 : -1);
  const isBasketball = after.league === 'nba' || after.league === 'ncaab';
  const takesLead = leadOf(before) <= 0 && leadOf(after) > 0;
  return {side, points: home + away, isBig: !isBasketball || takesLead};
}

/** the whole picture in words */
export function spokenGame(game: Game, now: number): string {
  const {away, home, awayScore, homeScore, state, clockLabel} = game;
  const teams = `${away.name} at ${home.name}`;
  if (state === 'scheduled') return `${teams}, ${startDay(game.startsAt, now)} ${startTime(game.startsAt)}`;
  if (state === 'postponed' || state === 'canceled') return `${teams}, ${state}`;
  if (awayScore === null || homeScore === null) return `${teams}, ${clockLabel}`;
  return `${away.name} ${awayScore}, ${home.name} ${homeScore}, ${clockLabel}`;
}
