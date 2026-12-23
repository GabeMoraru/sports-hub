/* Who was on a bet with its bettor, or against it: whoever tailed or faded it, and whom it tailed or faded itself. */
import {isStanding} from './limits.ts';
import type {Bet} from './types.ts';
import type {PublicBet} from './visibility.ts';

export interface BetCompany {
  /** member ids, whoever followed first */
  rodeWith: string[];
  faded: string[];
  /** whose bet this one tailed or faded; null when it did neither, or that bet is not known here */
  followed: {memberId: string; how: 'tailed' | 'faded'} | null;
}

/** `others`: every bet of the other members that is public by now */
export function companyOf(
  bet: Pick<Bet, 'id' | 'tailedBetId' | 'fadedBetId'>,
  others: readonly PublicBet[],
): BetCompany {
  const followers = others.filter(isStanding).sort((a, b) => a.placedAt - b.placedAt);
  const membersWith = (link: 'tailedBetId' | 'fadedBetId') => [
    ...new Set(followers.filter((one) => one[link] === bet.id).map(({memberId}) => memberId)),
  ];
  const followedId = bet.tailedBetId ?? bet.fadedBetId;
  const followed = followedId ? others.find(({id}) => id === followedId) : undefined;
  return {
    rodeWith: membersWith('tailedBetId'),
    faded: membersWith('fadedBetId'),
    followed: followed ? {memberId: followed.memberId, how: bet.tailedBetId ? 'tailed' : 'faded'} : null,
  };
}
