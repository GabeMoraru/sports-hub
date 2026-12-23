/* Tails and fades as the screens show them, read from the hub and worked out by src/model/follows.ts. Call inside
   $derived, with `showHistory` held for me and for the member. */
import {bettorOf, seasonFollowRecord, timesTailedIn} from '../model/follows.ts';
import type {Bet} from '../model/types.ts';
import type {PublicBet} from './hubSource.ts';
import {hub} from './hub.svelte.ts';
import {isUnseen, unseenResults} from './unseenResults.svelte.ts';

/** whose pick this bet follows; null: nobody's */
export function followedBy(
  bet: Pick<Bet, 'tailedBetId' | 'fadedBetId'>,
): {verb: 'Tailing' | 'Fading'; memberId: string} | null {
  const followedBetId = bet.tailedBetId ?? bet.fadedBetId;
  return followedBetId ? {verb: bet.tailedBetId ? 'Tailing' : 'Fading', memberId: bettorOf(followedBetId)} : null;
}

/** how my bets on this member's picks have gone this season, as far as I have seen */
export function myFollowRecord(memberId: string) {
  const {week, myBets, memberId: myId, history} = hub;
  if (!week || !myBets || !myId || memberId === myId) return null;
  return seasonFollowRecord(memberId, {
    seasonId: week.seasonId,
    history: history[myId] ?? null,
    bets: myBets,
    unseenIds: unseenResults().map(({id}) => id),
  });
}

/** how often this member was tailed this season: the final weeks, and what is public of the one being played */
export function timesTailed(memberId: string): number {
  const {week, history, myBets, otherBets} = hub;
  if (!week) return 0;
  const recorded = history[memberId]?.seasons[week.seasonId]?.weeks ?? {};
  const before = Object.values(recorded).reduce((sum, {timesTailed: times = 0}) => sum + times, 0);
  if (recorded[week.number]?.timesTailed !== undefined) return before;
  // one of mine that is void still counts until I have seen it: the number must not tell
  const mine = (myBets ?? [])
    .filter(({weekId}) => weekId === week.id)
    .map((bet): Bet => (isUnseen(bet.id) && bet.status !== 'rejected' ? {...bet, status: 'open'} : bet));
  const isThisWeeks = ({weekId}: PublicBet) => weekId === week.id;
  return before + timesTailedIn([...mine, ...(otherBets ?? []).filter(isThisWeeks)], memberId);
}
