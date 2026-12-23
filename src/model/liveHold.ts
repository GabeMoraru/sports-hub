/* A live bet's hold: the wait between the tap and the bet standing, so nobody can bet on what they saw on TV before the
   line did. docs/architecture.md, "A live bet". */
import {relabel} from './labels.ts';
import {BOOST_LONGEST_PRICE, isSameOrBetterPrice, isValidPrice, parlayPrice, payoutOf} from './odds.ts';
import type {AmericanPrice, Bet, BetLeg, League, Market, Week} from './types.ts';

const SECOND = 1000;
/** The first hold: longer than the live line takes to move after a score, as measured on December 21, 2026 (the numbers are
    in docs/architecture.md). Baseball waits for its season. A line slower than this once in a while is caught by the
    play-by-play afterwards (past posting, below). */
export const LIVE_HOLD_MS: Record<League, number> = {
  nfl: 30 * SECOND,
  nba: 20 * SECOND,
  ncaaf: 30 * SECOND,
  ncaab: 30 * SECOND,
  mlb: 30 * SECOND,
};
/** after accepting changed odds: shorter, but still longer than the line usually takes in any league measured */
export const SECOND_HOLD_MS = 20 * SECOND;
/** how long changed odds wait for an answer */
export const OFFER_MS = 30 * SECOND;
/** no usable price this long after the hold: the bet is turned away rather than left hanging */
const GIVE_UP_MS = 120 * SECOND;

/** When a pending bet's hold ends. `offeredPrice` is only set on a pending bet once its bettor accepted a change. */
export function holdEndsAt(bet: Pick<Bet, 'legs' | 'placedAt' | 'offeredPrice'>): number {
  if (bet.offeredPrice !== null) return bet.placedAt + SECOND_HOLD_MS;
  const holds = bet.legs.filter((leg) => leg.phase === 'live').map((leg) => LIVE_HOLD_MS[leg.league]);
  return bet.placedAt + Math.max(0, ...holds);
}

/** a boost never pays on more than its longest price, even when a live line drifts past it */
const heldPrice = (bet: Bet, price: AmericanPrice) =>
  bet.boostPercent > 0 && price > BOOST_LONGEST_PRICE ? BOOST_LONGEST_PRICE : price;

function withTerms(bet: Bet, terms: {line: number | null; price: AmericanPrice}[]): Pick<Bet, 'legs' | 'payout'> {
  const legs = bet.legs.map((leg, index): BetLeg => ({
    ...leg,
    line: terms[index].line,
    price: heldPrice(bet, terms[index].price),
    label: relabel(leg, terms[index].line),
  }));
  return {
    legs,
    payout: payoutOf(
      bet.stake,
      legs.map((leg) => leg.price),
      bet.boostPercent,
    ),
  };
}

const turnedAway = (bet: Bet, now: number): Bet => ({...bet, status: 'rejected', offer: null, settledAt: now});

/**
 * Decides a pending bet from prices read at or after the end of its hold. Returns the same object while it must keep
 * waiting (hold not over, or a live price older than the hold's end), else a new one: `open`, `oddsChanged`, `rejected`.
 */
export function decideHold(bet: Bet, markets: readonly Market[], now: number): Bet {
  if (bet.status !== 'pending') return bet;
  const endsAt = holdEndsAt(bet);
  if (now < endsAt) return bet;
  if (now > endsAt + GIVE_UP_MS) return turnedAway(bet, now);
  const terms: {line: number | null; price: AmericanPrice}[] = [];
  let isSameOrBetter = true;
  let isWaiting = false;
  for (const leg of bet.legs) {
    const market = markets.find((candidate) => candidate.id === leg.marketId);
    if (leg.phase === 'live' && market && market.status !== 'closed' && market.checkedAt < endsAt) {
      isWaiting = true;
      continue;
    }
    const selection = market?.selections.find((candidate) => candidate.side === leg.side);
    const hasStartedSince = leg.phase === 'pregame' && now >= leg.gameStartsAt;
    if (market?.status !== 'open' || !selection || !isValidPrice(selection.price) || hasStartedSince)
      return turnedAway(bet, now);
    if (selection.line !== leg.line || !isSameOrBetterPrice(selection.price, leg.price)) isSameOrBetter = false;
    terms.push({line: selection.line, price: selection.price});
  }
  if (isWaiting) return bet;
  if (isSameOrBetter) return {...bet, ...withTerms(bet, terms), status: 'open', acceptedAt: now, offer: null};
  const offered = terms.map((term) => ({...term, price: heldPrice(bet, term.price)}));
  return {
    ...bet,
    status: 'oddsChanged',
    offeredPrice: parlayPrice(offered.map((term) => term.price)),
    offer: {legs: offered, expiresAt: now + OFFER_MS},
  };
}

/**
 * The bettor's answer to changed odds; also call it with `accept` false once `offer.expiresAt` has passed. Accepting is
 * a new bet as far as timing goes: `placedAt` moves to now, so the past-posting check covers what happened meanwhile.
 */
export function answerOffer(bet: Bet, accept: boolean, week: Pick<Week, 'bettingClosesAt'>, now: number): Bet {
  if (bet.status !== 'oddsChanged' || !bet.offer) return bet;
  if (!accept || now >= bet.offer.expiresAt || now >= week.bettingClosesAt) return turnedAway(bet, now);
  return {...bet, ...withTerms(bet, bet.offer.legs), status: 'pending', offer: null, placedAt: now};
}

// ---- past posting

/**
 * A line move sooner than this after a score is about something else. From the reactions measured (docs/architecture.md):
 * football 13 to 19 seconds; basketball half within 6 or 7 and nearly all within 11, so the quickest about 3. A
 * basketball move this early that was about something else gives nothing away: the hold outlasts the real reaction, and a
 * price that got worse comes back as changed odds. Baseball is not measured yet.
 */
const FASTEST_REACTION_MS: Record<League, number> = {
  nfl: 10 * SECOND,
  ncaaf: 10 * SECOND,
  mlb: 10 * SECOND,
  nba: 3 * SECOND,
  ncaab: 3 * SECOND,
};
/** how long after a score a line that has not moved is taken for one that has not noticed. A basket often leaves the
    line where it was, and the hold already outlasts the reaction; a touchdown or a run always moves it. */
const UNNOTICED_MS: Record<League, number> = {
  nfl: 180 * SECOND,
  ncaaf: 180 * SECOND,
  mlb: 180 * SECOND,
  nba: 45 * SECOND,
  ncaab: 45 * SECOND,
};
/** a player's line need not react to someone else's score */
const PROP_UNNOTICED_MS = 60 * SECOND;

/**
 * Was this live leg bet after a score its price had not caught up with? `scoredAt`: when each scoring play really
 * happened; `lineMovedAt`: when this market's line or price moved. It voids the bet whichever team scored: voiding only
 * lucky ones would be the house cheating.
 */
export function isPastPosted(
  bet: Pick<Bet, 'placedAt' | 'acceptedAt'>,
  leg: Pick<BetLeg, 'phase' | 'league' | 'marketKind'>,
  scoredAt: readonly number[],
  lineMovedAt: readonly number[],
): boolean {
  const {placedAt, acceptedAt} = bet;
  if (leg.phase !== 'live' || acceptedAt === null) return false;
  const unnoticed = leg.marketKind === 'playerProp' ? PROP_UNNOTICED_MS : UNNOTICED_MS[leg.league];
  return scoredAt.some(
    (score) =>
      score <= placedAt &&
      acceptedAt - score < unnoticed &&
      !lineMovedAt.some((move) => move >= score + FASTEST_REACTION_MS[leg.league] && move <= acceptedAt),
  );
}
