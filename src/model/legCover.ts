/* A graded leg against the number it had to beat: how far along it got, and by how much it cleared or fell short. The
   same margins as the grade (settlement.ts), so the two cannot disagree. */
import {formatSpread} from './odds.ts';
import {gradeLeg, legMargin, propMargin} from './settlement.ts';
import type {BetLeg, Game} from './types.ts';

export interface LegCover {
  /** the number to beat as the board writes it: "-3", "47.5", "Win" */
  line: string;
  /** past the line (positive) or short of it; for an under, room left */
  margin: number;
  /** how far along it got: 1 is on the line, 0 the very start. An under stays below 1 to win. */
  reach: number;
  isUnder: boolean;
  /** "Covered by 4", "Over by 7.5", "Short by 2" */
  words: string;
}

/** a lead has no start to measure from, so each point moves it by this share of the way to the line */
const REACH_PER_POINT = {run: 0.16, point: 0.045};
const FURTHEST = 1.5;
const LEAST = 0.06;
/** this near the line, either way, it was in doubt to the end */
const CLOSE_REACH = 0.06;

function wordsFor(leg: BetLeg, margin: number): string {
  if (margin === 0) return 'On the number';
  const by = Math.abs(margin);
  if (leg.marketKind === 'moneyline') return `${margin > 0 ? 'Won' : 'Lost'} by ${by}`;
  if (leg.marketKind === 'spread') return margin > 0 ? `Covered by ${by}` : `Short by ${by}`;
  if (leg.side === 'under') return `${margin > 0 ? 'Under' : 'Over'} by ${by}`;
  return margin > 0 ? `Over by ${by}` : `Short by ${by}`;
}

/** null when there is nothing to measure: called off, a touchdown or a home run, a number that is not known */
export function legCover(
  leg: BetLeg,
  game: Pick<Game, 'id' | 'league' | 'state' | 'homeScore' | 'awayScore' | 'isShortened'> | null,
): LegCover | null {
  const {marketKind, side, line, result} = leg;
  if (result === 'open' || result === 'void') return null;
  const isUnder = side === 'under';
  const along = (value: number, goal: number) => Math.min(FURTHEST, Math.max(LEAST, value / goal));
  if (marketKind === 'playerProp') {
    const {statValue} = leg;
    if (statValue === undefined || !line) return null;
    // "25+" is reached by 25: it is measured in whole steps from there, and never by halves
    const isAtLeast = side === 'yes';
    const goal = isAtLeast ? Math.ceil(line) : line;
    const margin = propMargin(leg, statValue);
    if (Math.sign(margin) !== {won: 1, lost: -1, push: 0}[result]) return null;
    const by = Math.abs(statValue - goal);
    const words = !isAtLeast ? wordsFor(leg, margin) : by ? `${margin > 0 ? 'Over' : 'Short'} by ${by}` : 'Got there';
    const reach = along(statValue, isAtLeast ? goal - 0.5 : goal);
    return {line: isAtLeast ? `${goal}+` : String(line), margin, reach, isUnder, words};
  }
  const facts = game && {...game, players: null};
  const margin = facts && legMargin(leg, facts);
  if (margin === null || gradeLeg(leg, facts!) !== result) return null;
  if (marketKind === 'total') {
    if (!line) return null;
    const total = isUnder ? line - margin : line + margin;
    return {line: String(line), margin, reach: along(total, line), isUnder, words: wordsFor(leg, margin)};
  }
  const step = leg.league === 'mlb' ? REACH_PER_POINT.run : REACH_PER_POINT.point;
  return {
    line: marketKind === 'spread' ? formatSpread(line ?? 0) : 'Win',
    margin,
    reach: along(1 + margin * step, 1),
    isUnder: false,
    words: wordsFor(leg, margin),
  };
}

/** in doubt to the end: it finished right at the line */
export const isPhotoFinish = (cover: LegCover | null) => !!cover && Math.abs(cover.reach - 1) <= CLOSE_REACH;
