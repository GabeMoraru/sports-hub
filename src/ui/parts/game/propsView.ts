/* A game's player props, arranged for finding one fast: a market at a time, or every line of the players a name
   matches; either way for one team or both. */
import {marketRefusal} from '../../../model/betting.ts';
import {STAT_NAMES} from '../../../model/labels.ts';
import type {Game, Market, PropStat, PropSubject, Week} from '../../../model/types.ts';

export type PropMarket = Market & {prop: PropSubject};
/** a market's button, as a sportsbook shortens it, so all of them fit in two rows */
export const SHORT_STAT_NAMES: Record<PropStat, string> = {
  ...STAT_NAMES,
  passingYards: 'Pass Yds',
  passingTouchdowns: 'Pass TDs',
  rushingYards: 'Rush Yds',
  receivingYards: 'Rec Yds',
  anytimeTouchdown: 'Anytime TD',
};
const STAT_ORDER = Object.keys(STAT_NAMES) as PropStat[];

/** the props that can still be bet, or will be again once a suspension lifts */
export const offeredProps = (markets: readonly Market[], game: Game, week: Week | null | undefined, now: number) =>
  markets.filter(
    (market): market is PropMarket =>
      !!market.prop &&
      market.selections.length > 0 &&
      !!week &&
      marketRefusal(market, game, week, now) !== 'marketClosed',
  );

/** the statistics on offer, in the order bettors look for them */
export const statsOf = (props: readonly PropMarket[]) =>
  STAT_ORDER.filter((stat) => props.some((market) => market.prop.stat === stat));

/** without accents, dots or case: "luka doncic" finds "Luka Dončić", "aj" finds "A.J." */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f.'’]/g, '')
    .toLowerCase();
const matches = (name: string, search: string) => {
  const words = plain(name).split(/[\s-]+/);
  return plain(search)
    .split(/\s+/)
    .filter(Boolean)
    .every((part) => words.some((word) => word.startsWith(part)));
};
const lineOf = (market: Market) => market.selections[0]?.line ?? 0;

export interface PropFilter {
  stat: PropStat | null;
  /** null: both teams */
  teamId: string | null;
  search: string;
}
/** With a search, every market of the players it finds, player by player; else one market, the biggest numbers first. */
export function findProps(props: readonly PropMarket[], {stat, teamId, search}: PropFilter): PropMarket[] {
  const isSearching = search.trim() !== '';
  return props
    .filter(
      ({prop}) =>
        (!teamId || prop.teamId === teamId) && (isSearching ? matches(prop.playerName, search) : prop.stat === stat),
    )
    .sort((a, b) => {
      const byName = a.prop.playerName.localeCompare(b.prop.playerName);
      const byStat = STAT_ORDER.indexOf(a.prop.stat) - STAT_ORDER.indexOf(b.prop.stat);
      if (isSearching) return byName || byStat || lineOf(a) - lineOf(b);
      if (a.prop.playerId === b.prop.playerId) return lineOf(a) - lineOf(b);
      return lineOf(b) - lineOf(a) || a.selections[0].price - b.selections[0].price || byName;
    });
}
export const isOneWay = (market: Market) => market.selections.length === 1;
