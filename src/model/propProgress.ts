/* How a player prop is doing: the player's number against the bet's, live or graded, and the words for it. */
import {statNoun} from './labels.ts';
import {propMargin} from './settlement.ts';
import type {BetLeg, PlayerStats} from './types.ts';

export interface PropProgress {
  /** the player's number: so far, or the final one of a graded leg */
  value: number;
  /** past the bet's number (positive) or short of it (negative) */
  margin: number;
  /** the number to reach or stay under, as the bet says it; null for "to score a touchdown" */
  target: number | null;
  /** after the number: "of 24.5 points", "touchdowns" */
  unit: string;
}
type PropLeg = Pick<BetLeg, 'marketKind' | 'side' | 'line' | 'prop' | 'statValue'>;

/** null when it isn't a prop or the player's number is not known. `stats`: the player's, so far */
export function propProgress(leg: PropLeg, stats: PlayerStats | null): PropProgress | null {
  const {marketKind, prop, side, line, statValue} = leg;
  if (marketKind !== 'playerProp' || !prop) return null;
  const value = statValue ?? stats?.[prop.stat];
  if (value === undefined) return null;
  const margin = propMargin(leg, value);
  if (prop.stat === 'anytimeTouchdown' || line === null)
    return {value, margin, target: null, unit: statNoun(prop.stat, value)};
  // "25+" is a 24.5 that is bet one way
  const target = side === 'yes' ? Math.ceil(line) : line;
  return {value, margin, target, unit: `of ${target} ${statNoun(prop.stat, target)}`};
}

/** what is left to do, while the game is on */
export function propWords({side, prop}: Pick<BetLeg, 'side' | 'prop'>, {margin, target}: PropProgress): string {
  if (target === null) {
    if (prop?.stat === 'anytimeTouchdown') return margin > 0 ? 'Scored' : 'Hasn’t scored yet';
    return margin > 0 ? 'Got there' : 'None yet';
  }
  if (margin === 0) return 'On the number';
  if (side === 'under') return margin > 0 ? `Room for ${Math.ceil(margin) - 1} more` : 'Over the number';
  return margin > 0 ? 'Got there' : `Needs ${Math.floor(-margin) + 1} more`;
}
