/* Who was on a settled bet with me, in a line: "3 rode with you. HalftimeHero faded you. You tailed ChalkWitch." */
import {followedBy} from '../../../app/follows.ts';
import type {Followers} from '../../../model/follows.ts';
import type {Bet} from '../../../model/types.ts';
import {nameOf} from '../names.ts';

const who = (memberIds: readonly string[]) =>
  memberIds.length === 1 ? nameOf(memberIds[0]) : String(memberIds.length);

export function companyWords(bet: Bet, {tailed, faded}: Followers): string {
  const followed = followedBy(bet);
  return [
    tailed.length > 0 && `${who(tailed)} rode with you.`,
    faded.length > 0 && `${who(faded)} faded you.`,
    followed && `You ${followed.verb === 'Tailing' ? 'tailed' : 'faded'} ${nameOf(followed.memberId)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}
/** whose names go into the ticket: with me first, then against me */
export const punchedNamesOf = ({tailed, faded}: Followers) => [...tailed, ...faded].map(nameOf);
