/* Which moments of a bet everyone hears about. Before betting closes the texts never name chips: a stake is still a
   secret then. The interface puts the member's name in front ("… hit a 4-leg parlay at +1120"). */
import {isBroke} from './limits.ts';
import {formatPrice, parlayPrice} from './odds.ts';
import {type GameFacts, legMargin} from './settlement.ts';
import type {Bet, BetLeg, FeedItem, FeedKind, Game, Week} from './types.ts';
import {betVisibility} from './visibility.ts';

/** a win worth telling: this much profit, or a price this long */
export const BIG_WIN_PROFIT = 300;
const BIG_WIN_PRICE = 400;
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
  const price = formatPrice(parlayPrice(legs.map((leg) => leg.price)));
  return legs.length === 1 ? `${legs[0].label} at ${price}` : `a ${legs.length}-leg parlay at ${price}`;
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

export interface FeedContext {
  /** the games the bet touches, with their final facts where known */
  facts: readonly GameFacts[];
  /** the member's bankroll and bets this week, this bet's result included */
  bankroll: number;
  weekBets: readonly Bet[];
  at: number;
}

/**
 * The items a bet deserves once it has settled. Ids are stable: after a correction, store what this returns and delete
 * the bet's other items.
 */
export function feedItemsFor(bet: Bet, {facts, bankroll, weekBets, at}: FeedContext): FeedItem[] {
  if (bet.isPractice || (bet.status !== 'won' && bet.status !== 'lost')) return [];
  const items: FeedItem[] = [];
  if (bet.isAllIn) {
    items.push(itemFor(bet, 'allIn', `went all in on ${describe(bet)} and ${bet.status}`, at));
  } else if (bet.status === 'won') {
    const price = parlayPrice(bet.legs.filter((leg) => leg.result === 'won').map((leg) => leg.price));
    if (price >= BIG_WIN_PRICE || bet.payout - bet.stake >= BIG_WIN_PROFIT)
      items.push(itemFor(bet, 'bigWin', `hit ${describe(bet)}`, at));
  }
  if (bet.status === 'lost') {
    const badBeat = badBeatText(bet, facts);
    if (badBeat) items.push(itemFor(bet, 'badBeat', badBeat, at));
    if (isBroke(bankroll, weekBets)) items.push(itemFor(bet, 'bust', 'is out of chips for the week', at));
  }
  return items;
}

/** a bet its bettor chose to show before the game */
export function sharedBetItem(bet: Bet, at: number): FeedItem | null {
  if (!bet.isShared || bet.isPractice || bet.status !== 'open') return null;
  return itemFor(bet, 'sharedBet', `is on ${describe(bet)}`, at);
}

/** may a settled bet's items go out yet? A parlay lost on Thursday with a leg on Sunday must not give Sunday away. */
export function canPost(
  bet: Bet,
  week: Pick<Week, 'bettingClosesAt'>,
  games: readonly Pick<Game, 'id' | 'state'>[],
  now: number,
) {
  return betVisibility(bet, week, games, now) !== 'hidden';
}
