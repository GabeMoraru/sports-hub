/* What a group parlay says about itself: who may do what next, and until when. Who has not bet it is never named. */
import type {GroupView} from '../../../app/groupParlays.ts';
import {hub} from '../../../app/hub.svelte.ts';
import {MAX_GROUP_LEGS, MIN_GROUP_LEGS} from '../../../model/groupParlay.ts';
import {count} from '../figures.ts';
import {timeOrDay} from '../home/times.ts';
import {nameOf} from '../names.ts';

export const groupTitle = ({starterId}: Pick<GroupView, 'starterId'>) =>
  starterId === hub.memberId ? 'Your group parlay' : `${nameOf(starterId)}’s group parlay`;

/** "2 of 4 have it" */
export const holdersWords = ({holders, contributorIds, myBet}: GroupView) =>
  `${holders} of ${contributorIds.length} ${holders === 1 ? 'has' : 'have'} it${myBet ? ', you included' : ''}`;

/** its size and its end, for a row: "3 of 6 picks. Lapses 7:30 PM" */
export function groupLine(view: GroupView, now: number): string {
  const until = timeOrDay(view.endsAt, now);
  if (view.isLocked) return `Locked with ${view.legs.length} picks, bet it by ${until}. ${holdersWords(view)}`;
  return `${view.legs.length} of ${MAX_GROUP_LEGS} picks. Lapses ${until}`;
}

export function groupStatus(view: GroupView): string {
  const {legs, isLocked, stage, myLeg, myBet, starterId, contributorIds} = view;
  if (stage === 'lapsed') return 'It lapsed. Its first game started before it was locked.';
  if (stage === 'played') return `Its first game has started. ${holdersWords(view)}.`;
  if (myBet) return `It’s your bet now, and in My bets. ${holdersWords(view)}.`;
  if (isLocked) {
    const off = legs.find(({isOffered}) => !isOffered);
    if (off) return `${off.label} is off the board right now, so nobody can bet it.`;
    if (myLeg) return `Nothing on it changes now. Your stake is your own. ${holdersWords(view)}.`;
    return `Only the ${contributorIds.length} with a pick on it can bet it. ${holdersWords(view)}.`;
  }
  const missing = MIN_GROUP_LEGS - legs.length;
  const isStarter = starterId === hub.memberId;
  if (!myLeg)
    return `Everyone adds one pick, each from another game. ${nameOf(starterId)} can lock it ${missing > 0 ? `from ${MIN_GROUP_LEGS} picks on` : 'any time now'}.`;
  if (missing > 0)
    return `${missing === 1 ? 'One more pick' : count(missing, 'more pick')} from the others, and ${isStarter ? 'you' : nameOf(starterId)} can lock it.`;
  return isStarter
    ? `Lock it now, or wait for ${MAX_GROUP_LEGS - legs.length === 1 ? 'one more pick' : `up to ${MAX_GROUP_LEGS - legs.length} more`}. Then each of you can bet it.`
    : `${nameOf(starterId)} can lock it any time now. Then each of you can bet it.`;
}

/** until when, and why then; '' once that has passed */
export function groupEnd({stage, endsAt, endedBy}: GroupView, now: number): string {
  if (stage !== 'open' && stage !== 'locked') return '';
  const why = endedBy ? `when ${endedBy} starts` : 'when betting closes';
  return stage === 'open'
    ? `Lapses ${timeOrDay(endsAt, now)}, ${why}, unless it’s locked.`
    : `Can be bet until ${timeOrDay(endsAt, now)}, ${why}.`;
}
