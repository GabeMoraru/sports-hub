/* What others may see of a bet, and when. The stake stays hidden until betting closes for the week,
   whatever else is out, and so does all that hints at it or at the bettor's chips. */
import type {Bet, Game, Week} from './types.ts';

/** a bet as others see it: whatever hints at chips is null until betting closes */
export interface PublicBet extends Omit<Bet, 'stake' | 'payout' | 'isAllIn' | 'isPractice'> {
  stake: number | null;
  payout: number | null;
  /** null until betting closes: an All In is every chip left, a practice bet says that none are */
  isAllIn: boolean | null;
  isPractice: boolean | null;
}
export type BetVisibility = 'hidden' | 'withoutStake' | 'full';
type StartedGame = Pick<Game, 'id' | 'state'>;

/** `games`: every game the bet touches; one that is missing counts as not started */
export function betVisibility(
  bet: Bet,
  week: Pick<Week, 'bettingClosesAt'>,
  games: readonly StartedGame[],
  now: number,
): BetVisibility {
  // a live bet in its hold, or turned away after it, is nobody else's business
  if (bet.status === 'pending' || bet.status === 'oddsChanged' || bet.status === 'rejected') return 'hidden';
  if (now >= week.bettingClosesAt) return 'full';
  const hasStarted = (gameId: string) =>
    games.some((game) => game.id === gameId && (game.state === 'live' || game.state === 'final'));
  return bet.isShared || bet.legs.every((leg) => hasStarted(leg.gameId)) ? 'withoutStake' : 'hidden';
}

/** the copy for `publicBets/{betId}`, or null while others may not know the bet exists */
export function publicCopy(
  bet: Bet,
  week: Pick<Week, 'bettingClosesAt'>,
  games: readonly StartedGame[],
  now: number,
): PublicBet | null {
  const visibility = betVisibility(bet, week, games, now);
  if (visibility === 'hidden') return null;
  return visibility === 'full' ? {...bet} : {...bet, stake: null, payout: null, isAllIn: null, isPractice: null};
}

/** remaining chips are private until betting closes; everyone's are public after */
export function canSeeBankroll(
  viewerId: string,
  memberId: string,
  week: Pick<Week, 'bettingClosesAt'>,
  now: number,
): boolean {
  return viewerId === memberId || now >= week.bettingClosesAt;
}
