/* ESPN's propBets for one NBA or MLB event, with the two rosters, to player prop markets.
   Over and under are not labelled: an over/under market is exactly two rows with the same player, type and number, the
   over first. Anything else is left out. The raw answer is several hundred KB; only these markets are kept. */
import type {Market, PropStat, PropSubject} from '../../../src/model/types.ts';
import {
  arePricesSane,
  isPropLinePlausible,
  parseAmericanPrice,
  parseNumber,
  propMarketId,
  selection,
} from './sanity.ts';

interface PropType {
  name: string;
  stat: PropStat;
  /** 'oneWay': a single "1+" price, offered as yes */
  shape: 'overUnder' | 'oneWay';
}

/** ESPN's prop type ids, NBA and MLB (they do not overlap). The name is checked too. */
const PROP_TYPES: Record<string, PropType> = {
  '1': {name: 'Total Points', stat: 'points', shape: 'overUnder'},
  '2': {name: 'Total Assists', stat: 'assists', shape: 'overUnder'},
  '3': {name: 'Total Rebounds', stat: 'rebounds', shape: 'overUnder'},
  '4': {name: 'Total 3-Point Field Goals', stat: 'threes', shape: 'overUnder'},
  '90': {name: 'Total Points, Rebounds, and Assists', stat: 'pointsReboundsAssists', shape: 'overUnder'},
  '46': {name: 'Total Strikeouts', stat: 'strikeouts', shape: 'overUnder'},
  '52': {name: 'Total Bases', stat: 'totalBases', shape: 'overUnder'},
  '53': {name: 'Total Hits', stat: 'hits', shape: 'overUnder'},
  '240': {name: 'Home Runs Milestones', stat: 'homeRuns', shape: 'oneWay'},
};

export interface RosterPlayer {
  playerId: string;
  playerName: string;
  teamId: string;
}

interface RawAthlete {
  id?: string;
  displayName?: string;
}

/** a site-API team roster: a flat list (basketball) or lists by position (football, baseball) */
export function parseRoster(teamId: string, json: unknown): RosterPlayer[] {
  const athletes = (json as {athletes?: (RawAthlete & {items?: RawAthlete[]})[]} | null)?.athletes;
  if (!Array.isArray(athletes)) throw new Error(`ESPN roster for team ${teamId}: no athletes array`);
  return athletes
    .flatMap((entry) => entry.items ?? [entry])
    .flatMap(({id, displayName}) => (id && displayName ? [{playerId: id, playerName: displayName, teamId}] : []));
}

interface RawProp {
  athlete?: {$ref?: string};
  type?: {id?: string; name?: string};
  odds?: {american?: {value?: string}};
  current?: {target?: {value?: number}};
}

/** players in neither roster are left out: their name and team would be a guess */
export function parseProps(gameId: string, pages: unknown[], roster: RosterPlayer[], checkedAt: number): Market[] {
  const players = new Map(roster.map((player) => [player.playerId, player]));
  const groups = new Map<string, {type: PropType; player: RosterPlayer; line: number; prices: (number | null)[]}>();
  for (const page of pages) {
    const items = (page as {items?: RawProp[]} | null)?.items;
    if (!Array.isArray(items)) throw new Error(`ESPN props for ${gameId}: no items array`);
    for (const item of items) {
      const type = PROP_TYPES[item.type?.id ?? ''];
      const playerId = item.athlete?.$ref?.match(/\/athletes\/(\d+)/)?.[1];
      const player = playerId ? players.get(playerId) : undefined;
      const target = parseNumber(item.current?.target?.value);
      if (!type || type.name !== item.type?.name || !player || target === null) continue;
      // of the milestones only "1+" is a market here
      if (type.shape === 'oneWay' && target !== 1) continue;
      const line = type.shape === 'oneWay' ? 0.5 : target;
      const key = `${player.playerId}:${type.stat}:${line}`;
      let group = groups.get(key);
      if (!group) groups.set(key, (group = {type, player, line, prices: []}));
      group.prices.push(parseAmericanPrice(item.odds?.american?.value));
    }
  }
  return [...groups.values()].flatMap(({type, player, line, prices}) => {
    const id = propMarketId(gameId, player.playerId, type.stat, line);
    const [first, second] = prices;
    const isOneWay = type.shape === 'oneWay';
    if (prices.length !== (isOneWay ? 1 : 2) || first == null || (!isOneWay && second == null)) return [];
    const isOpen = isPropLinePlausible(type.stat, line) && (isOneWay || arePricesSane(first, second as number));
    const prop: PropSubject = {...player, stat: type.stat};
    return [
      {
        id,
        gameId,
        kind: 'playerProp' as const,
        phase: 'pregame' as const,
        status: isOpen ? ('open' as const) : ('suspended' as const),
        selections: isOneWay
          ? [selection(id, 'yes', null, first)]
          : [selection(id, 'over', line, first), selection(id, 'under', line, second as number)],
        prop,
        checkedAt,
        movedAt: checkedAt,
      },
    ];
  });
}
