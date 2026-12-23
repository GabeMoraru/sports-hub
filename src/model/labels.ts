/* How a bet reads on a slip: "Chiefs -3.5", "Over 47.5", "Jalen Brunson 25+ Points". */
import {formatSpread} from './odds.ts';
import type {BetLeg, Game, MarketKind, PropStat, PropSubject, Reaction, SelectionSide} from './types.ts';

export const STAT_NAMES: Record<PropStat, string> = {
  points: 'Points',
  rebounds: 'Rebounds',
  assists: 'Assists',
  threes: 'Threes',
  pointsReboundsAssists: 'Pts + Reb + Ast',
  passingYards: 'Passing Yards',
  passingTouchdowns: 'Passing Touchdowns',
  rushingYards: 'Rushing Yards',
  receivingYards: 'Receiving Yards',
  receptions: 'Receptions',
  anytimeTouchdown: 'Anytime Touchdown',
  strikeouts: 'Strikeouts',
  hits: 'Hits',
  totalBases: 'Total Bases',
  homeRuns: 'Home Runs',
};

export const REACTION_NAMES: Record<Reaction, string> = {
  fire: 'Fire',
  laugh: 'Laugh',
  skull: 'Skull',
  respect: 'Respect',
};
export const REACTIONS = Object.keys(REACTION_NAMES) as Reaction[];

/** a statistic after a number: "24 points", "1 rebound" */
export function statNoun(stat: PropStat, value: number): string {
  const noun = stat === 'anytimeTouchdown' ? 'touchdowns' : STAT_NAMES[stat].toLowerCase();
  return value === 1 ? noun.replace(/s$/, '') : noun;
}

/** what a game is scored in */
export const scoringUnit = ({league}: Pick<BetLeg, 'league'>) => (league === 'mlb' ? 'run' : 'point');
/** the smallest whole number past a line, and the largest one short of it */
export const firstOver = (line: number) => Math.floor(line) + 1;
export const lastUnder = (line: number) => Math.ceil(line) - 1;

export interface LabelParts {
  kind: MarketKind;
  side: SelectionSide;
  line: number | null;
  prop: PropSubject | null;
}

function propLabel({side, line, prop}: LabelParts): string {
  if (!prop) throw new Error('A player prop needs its player');
  const stat = STAT_NAMES[prop.stat];
  if (prop.stat === 'anytimeTouchdown' || line === null) return `${prop.playerName} ${stat}`;
  if (side === 'under') return `${prop.playerName} Under ${line} ${stat}`;
  // a whole number can push, so only a half reads as "25+"
  if (side === 'yes' || !Number.isInteger(line)) return `${prop.playerName} ${Math.ceil(line)}+ ${stat}`;
  return `${prop.playerName} Over ${line} ${stat}`;
}

export function selectionLabel(parts: LabelParts, game: Pick<Game, 'home' | 'away'>): string {
  const {kind, side, line} = parts;
  if (kind === 'playerProp') return propLabel(parts);
  if (kind === 'total') return `${side === 'over' ? 'Over' : 'Under'} ${line}`;
  const team = side === 'home' ? game.home.name : game.away.name;
  return kind === 'spread' ? `${team} ${formatSpread(line ?? 0)}` : `${team} to win`;
}

export function gameLabel(game: Pick<Game, 'home' | 'away'>): string {
  return `${game.away.abbreviation} @ ${game.home.abbreviation}`;
}

/** the same pick at a line that moved */
export function relabel(leg: BetLeg, line: number | null): string {
  if (line === leg.line || line === null || leg.marketKind === 'moneyline') return leg.label;
  if (leg.marketKind === 'playerProp') return propLabel({kind: 'playerProp', side: leg.side, line, prop: leg.prop});
  const beforeLine = leg.label.slice(0, leg.label.lastIndexOf(' ') + 1);
  return beforeLine + (leg.marketKind === 'spread' ? formatSpread(line) : line);
}
