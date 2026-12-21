/* What every market must pass before it takes a bet, and the small pieces both sources build markets with. */
import type {Market, MarketKind, MarketPhase, PropStat, Selection, SelectionSide} from '../../../src/model/types.ts';

export function isAmericanPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) >= 100 && Math.abs(value) <= 1_000_000;
}

/** "+110", "-115", "EVEN" or a number to a price; null when it is not one */
export function parseAmericanPrice(value: unknown): number | null {
  if (typeof value === 'string') value = /^even$/i.test(value) ? 100 : Number(value || NaN);
  return isAmericanPrice(value) ? value : null;
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === 'string') value = Number(value.trim() || NaN);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function impliedChance(price: number): number {
  return price < 0 ? -price / (100 - price) : 100 / (price + 100);
}

/** two sides of one market: valid prices whose implied chances add up to the book's usual margin */
export function arePricesSane(first: number, second: number): boolean {
  if (!isAmericanPrice(first) || !isAmericanPrice(second)) return false;
  const sum = impliedChance(first) + impliedChance(second);
  return sum >= 1 && sum <= 1.2;
}

const PROP_LINE_RANGE: Record<PropStat, readonly [number, number]> = {
  points: [0.5, 60.5],
  rebounds: [0.5, 25.5],
  assists: [0.5, 20.5],
  threes: [0.5, 9.5],
  pointsReboundsAssists: [2.5, 85.5],
  passingYards: [40.5, 450.5],
  passingTouchdowns: [0.5, 4.5],
  rushingYards: [0.5, 200.5],
  receivingYards: [0.5, 180.5],
  receptions: [0.5, 14.5],
  anytimeTouchdown: [0.5, 0.5],
  strikeouts: [0.5, 14.5],
  hits: [0.5, 3.5],
  totalBases: [0.5, 5.5],
  homeRuns: [0.5, 1.5],
};

export function isPropLinePlausible(stat: PropStat, line: number): boolean {
  const [low, high] = PROP_LINE_RANGE[stat];
  return Number.isInteger(line * 2) && line >= low && line <= high;
}

export function selection(marketId: string, side: SelectionSide, line: number | null, price: number): Selection {
  return {id: `${marketId}:${side}`, side, line, price};
}

export function propMarketId(gameId: string, playerId: string, stat: PropStat, line: number): string {
  return `${gameId}:playerProp:${playerId}:${stat}:${line}`;
}

export function gameMarketId(gameId: string, kind: Exclude<MarketKind, 'playerProp'>, phase: MarketPhase): string {
  return `${gameId}:${kind}${phase === 'live' ? ':live' : ''}`;
}

/**
 * The parsers know nothing of the last read, so they set movedAt to checkedAt. This keeps the old movedAt when nothing
 * moved, and the old selections when the fresh read suspended the market without any (so the lock has a line to cover).
 */
export function carryOver(previous: Market | undefined, next: Market): Market {
  if (!previous) return next;
  if (next.selections.length === 0) return {...next, selections: previous.selections, movedAt: previous.movedAt};
  const isSame =
    previous.selections.length === next.selections.length &&
    next.selections.every((s) =>
      previous.selections.some((p) => p.side === s.side && p.line === s.line && p.price === s.price),
    );
  return isSame ? {...next, movedAt: previous.movedAt} : next;
}
