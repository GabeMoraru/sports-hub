/* Live bets that are not placed yet, or were just answered: which to show on the game, and their numbers. The hold and
   the payout are the model's. */
import {holdEndsAt} from '../../../model/liveHold.ts';
import {relabel} from '../../../model/labels.ts';
import {formatPrice, payoutOf} from '../../../model/odds.ts';
import type {Bet} from '../../../model/types.ts';

/** how long an answer stays up */
const ANSWER_SHOWN_MS = 12_000;
/** a refusal is worth reading even by someone who opens the game a little later */
const REFUSAL_SHOWN_MS = 90_000;

export type HeldState = 'held' | 'checking' | 'offered' | 'accepted' | 'refused';
export function heldStateOf(bet: Bet, wasHeldHere: boolean, now: number): HeldState | null {
  if (bet.status === 'pending') return now < holdEndsAt(bet) ? 'held' : 'checking';
  if (bet.status === 'oddsChanged') return 'offered';
  if (bet.status === 'open' && wasHeldHere && now - (bet.acceptedAt ?? 0) < ANSWER_SHOWN_MS) return 'accepted';
  if (bet.status === 'rejected' && now - (bet.settledAt ?? 0) < REFUSAL_SHOWN_MS) return 'refused';
  return null;
}

/** whole seconds until the hold, or the offer, is over; null once it is */
export function secondsLeft(bet: Bet, now: number): number | null {
  const endsAt = bet.status === 'pending' ? holdEndsAt(bet) : (bet.offer?.expiresAt ?? now);
  return endsAt > now ? Math.ceil((endsAt - now) / 1000) : null;
}
export const holdSeconds = (bet: Bet) => Math.round((holdEndsAt(bet) - bet.placedAt) / 1000);

/** what the bet would be at the offered numbers */
export function offeredTerms(bet: Bet) {
  if (!bet.offer || bet.offeredPrice === null) return null;
  const {legs} = bet.offer;
  return {
    price: formatPrice(bet.offeredPrice),
    toWin:
      payoutOf(
        bet.stake,
        legs.map((leg) => leg.price),
        bet.boostPercent,
      ) - bet.stake,
    /** only the legs that moved */
    changes: bet.legs.flatMap((leg, index) => {
      const {line, price} = legs[index];
      if (line === leg.line && price === leg.price) return [];
      const was = `${leg.label} ${formatPrice(leg.price)}`;
      return [{was, now: `${relabel(leg, line)} ${formatPrice(price)}`}];
    }),
  };
}
