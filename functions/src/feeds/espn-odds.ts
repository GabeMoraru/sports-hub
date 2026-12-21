/* ESPN's odds list for one event to the spread, total and moneyline markets, pregame (DraftKings, provider 100) and
   live ("DraftKings - Live Odds", provider 200). A live market with any value missing on either side is suspended; a
   suspended market with a value missing carries no selections (carryOver in sanity.ts keeps the last ones). */
import type {League, Market, MarketKind, MarketPhase, Selection} from '../../../src/model/types.ts';
import {arePricesSane, gameMarketId, parseAmericanPrice, parseNumber, selection} from './sanity.ts';

const PROVIDER_PHASE: Record<string, MarketPhase> = {'100': 'pregame', '200': 'live'};

interface RawTeamOdds {
  moneyLine?: unknown;
  spreadOdds?: unknown;
  current?: {pointSpread?: {american?: string}};
}
interface RawOdds {
  provider?: {id?: string};
  spread?: unknown;
  overUnder?: unknown;
  overOdds?: unknown;
  underOdds?: unknown;
  homeTeamOdds?: RawTeamOdds;
  awayTeamOdds?: RawTeamOdds;
}

const MAXIMUM_SPREAD: Record<League, number> = {nba: 45, ncaab: 60, nfl: 40, ncaaf: 70, mlb: 15};
/** pregame totals; a live total only has to be positive and under the upper end (it includes the score so far) */
const TOTAL_RANGE: Record<League, readonly [number, number]> = {
  nba: [170, 290],
  ncaab: [90, 210],
  nfl: [25, 70],
  ncaaf: [25, 90],
  mlb: [4.5, 17],
};

function isTotalPlausible(league: League, phase: MarketPhase, total: number): boolean {
  const [low, high] = TOTAL_RANGE[league];
  const isInRange = phase === 'live' ? total > 0 && total <= high * 1.4 : total >= low && total <= high;
  return Number.isInteger(total * 2) && isInRange;
}

interface Context {
  gameId: string;
  league: League;
  phase: MarketPhase;
  checkedAt: number;
}

function market(
  context: Context,
  kind: Exclude<MarketKind, 'playerProp'>,
  build: (id: string) => {selections: Selection[]; isPlausible: boolean} | null,
): Market {
  const {gameId, phase, checkedAt} = context;
  const id = gameMarketId(gameId, kind, phase);
  const built = build(id);
  const [first, second] = built?.selections ?? [];
  const isOpen = !!built?.isPlausible && !!first && !!second && arePricesSane(first.price, second.price);
  return {
    id,
    gameId,
    kind,
    phase,
    status: isOpen ? 'open' : 'suspended',
    selections: built?.selections ?? [],
    prop: null,
    checkedAt,
    movedAt: checkedAt,
  };
}

function marketsFromOdds(context: Context, odds: RawOdds): Market[] {
  const {league, phase} = context;
  const {homeTeamOdds: home, awayTeamOdds: away} = odds;

  const moneyline = market(context, 'moneyline', (id) => {
    const homePrice = parseAmericanPrice(home?.moneyLine);
    const awayPrice = parseAmericanPrice(away?.moneyLine);
    if (homePrice === null || awayPrice === null) return null;
    return {
      selections: [selection(id, 'away', null, awayPrice), selection(id, 'home', null, homePrice)],
      isPlausible: true,
    };
  });

  const spread = market(context, 'spread', (id) => {
    // ESPN's `spread` is the home team's line
    const line = parseNumber(odds.spread);
    const homePrice = parseAmericanPrice(home?.spreadOdds);
    const awayPrice = parseAmericanPrice(away?.spreadOdds);
    if (line === null || homePrice === null || awayPrice === null) return null;
    const stated = parseNumber(home?.current?.pointSpread?.american);
    return {
      selections: [selection(id, 'away', 0 - line, awayPrice), selection(id, 'home', line, homePrice)],
      isPlausible:
        Number.isInteger(line * 2) && Math.abs(line) <= MAXIMUM_SPREAD[league] && (stated === null || stated === line),
    };
  });

  const total = market(context, 'total', (id) => {
    const line = parseNumber(odds.overUnder);
    const over = parseAmericanPrice(odds.overOdds);
    const under = parseAmericanPrice(odds.underOdds);
    if (line === null || over === null || under === null) return null;
    return {
      selections: [selection(id, 'over', line, over), selection(id, 'under', line, under)],
      isPlausible: isTotalPlausible(league, phase, line),
    };
  });

  return [spread, total, moneyline];
}

export function parseGameOdds(league: League, gameId: string, json: unknown, checkedAt: number): Market[] {
  const items = (json as {items?: RawOdds[]} | null)?.items;
  if (!Array.isArray(items)) throw new Error(`ESPN ${league} odds for ${gameId}: no items array`);
  return items.flatMap((odds) => {
    const phase = PROVIDER_PHASE[odds.provider?.id ?? ''];
    return phase ? marketsFromOdds({gameId, league, phase, checkedAt}, odds) : [];
  });
}
