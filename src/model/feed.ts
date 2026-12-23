/* Which moments of a bet everyone hears about. Before betting closes neither a text nor which items there are may hint
   at chips: stakes and bankrolls are still secret then, so an All In or an empty bankroll is told only after. The interface puts the member's name in front ("… hit a 4-leg parlay at +1120"). */
import {isBroke} from './limits.ts';
import {formatPrice, priceOf} from './odds.ts';
import {type GameFacts, legMargin} from './settlement.ts';
import type {Bet, BetLeg, FeedItem, FeedKind} from './types.ts';

/** a win worth telling has a price this long; the amount never decides, for the item alone would give the stake away */
export const BIG_WIN_PRICE = 300;
/** a win this large is big to its own bettor (the results reveal): never for what others see */
export const BIG_WIN_PROFIT = 300;
/** lost by no more than this: half a point on a total, one point on a spread */
const BAD_BEAT_MARGIN = 1;
/** a parlay this long, one leg short */
const BAD_BEAT_LEGS = 3;

/** one item per bet and kind, so settling twice cannot post twice */
const itemFor = (bet: Bet, kind: FeedKind, text: string, at: number): FeedItem => ({
  id: `${bet.id}:${kind}`,
  kind,
  memberId: bet.memberId,
  betId: bet.id,
  text,
  at,
  reactions: {},
});

function describe(bet: Bet): string {
  const counted = bet.legs.filter((leg) => leg.result !== 'push' && leg.result !== 'void');
  const legs = counted.length ? counted : bet.legs;
  const price = formatPrice(priceOf(bet, legs));
  if (legs.length === 1) return `${legs[0].label} at ${price}`;
  if (bet.groupParlay) return `the group parlay at ${price}`;
  return `a ${bet.sameGamePrice === undefined ? `${legs.length}-leg` : 'same game'} parlay at ${price}`;
}

function badBeatText(bet: Bet, facts: readonly GameFacts[]): string | null {
  const lost = bet.legs.filter((leg) => leg.result === 'lost');
  const isRestWon = bet.legs.every((leg) => leg.result !== 'open') && lost.length === 1;
  if (!isRestWon) return null;
  const [leg]: BetLeg[] = lost;
  const won = bet.legs.filter((other) => other.result === 'won').length;
  if (won >= BAD_BEAT_LEGS - 1) return `went ${won} for ${won + 1}: ${leg.label} sank ${describe(bet)}`;
  const game = facts.find((candidate) => candidate.id === leg.gameId);
  const margin = game && leg.marketKind !== 'moneyline' ? legMargin(leg, game) : null;
  if (margin === null || margin < -BAD_BEAT_MARGIN || leg.prop?.stat === 'anytimeTouchdown') return null;
  return `lost ${leg.label} by ${-margin === 0.5 ? 'half a point' : -margin}`;
}

/** the pick and its price in the words of a shared bet or a win ("is on Chiefs -3.5 at -110"), to set apart; null in any other */
export function pickInNews(text: string): {pick: string; price: string} | null {
  const [, pick, price] = /^(?:is on|hit) (?:a |the )?(.+) at (\S+)$/.exec(text) ?? [];
  return pick ? {pick: pick[0].toUpperCase() + pick.slice(1), price} : null;
}

export interface FeedContext {
  /** the games the bet touches, with their final facts where known */
  facts: readonly GameFacts[];
  /** the member's bankroll and bets this week, this bet's result included */
  bankroll: number;
  weekBets: readonly Bet[];
  at: number;
  /** betting has closed for the week */
  isClosed: boolean;
}

/** out of chips, and this was the bet that did it: the last one lost */
function isBust(bet: Bet, bankroll: number, weekBets: readonly Bet[]): boolean {
  if (bet.isPractice || !isBroke(bankroll, weekBets)) return false;
  const order = (one: Bet) => one.settledAt ?? 0;
  return !weekBets.some(
    (other) =>
      other.id !== bet.id &&
      !other.isPractice &&
      other.status === 'lost' &&
      (order(other) > order(bet) || (order(other) === order(bet) && other.id > bet.id)),
  );
}

/**
 * The items a bet deserves once it has settled. Ids are stable: after a correction, store what this returns and delete
 * the bet's other items.
 */
export function feedItemsFor(bet: Bet, {facts, bankroll, weekBets, at, isClosed}: FeedContext): FeedItem[] {
  // practice bets too: one that others see without its items would show that it is one
  if (bet.status !== 'won' && bet.status !== 'lost') return [];
  const items: FeedItem[] = [];
  if (isClosed && bet.isAllIn)
    items.push(itemFor(bet, 'allIn', `went all in on ${describe(bet)} and ${bet.status}`, at));
  if (bet.status === 'won') {
    const won = bet.legs.filter((leg) => leg.result === 'won');
    if (priceOf(bet, won) >= BIG_WIN_PRICE) items.push(itemFor(bet, 'bigWin', `hit ${describe(bet)}`, at));
  }
  if (bet.status === 'lost') {
    const badBeat = badBeatText(bet, facts);
    if (badBeat) items.push(itemFor(bet, 'badBeat', badBeat, at));
    if (isClosed && isBust(bet, bankroll, weekBets))
      items.push(itemFor(bet, 'bust', 'is out of chips for the week', at));
  }
  return items;
}

/** a bet its bettor chose to show before the game */
export function sharedBetItem(bet: Bet, at: number): FeedItem | null {
  if (!bet.isShared || bet.status !== 'open') return null;
  return itemFor(bet, 'sharedBet', `is on ${describe(bet)}`, at);
}
