/* Who was on a settled bet with me, in a line: "3 rode with you. HalftimeHero faded you. You tailed ChalkWitch." */
import {memberById} from '../../../app/hub.svelte.ts';
import type {BetCompany} from '../../../model/company.ts';

const nameOf = (memberId: string) => memberById(memberId)?.username ?? 'Someone';
const who = (memberIds: readonly string[]) =>
  memberIds.length === 1 ? nameOf(memberIds[0]) : String(memberIds.length);

export function companyWords({rodeWith, faded, followed}: BetCompany): string {
  return [
    rodeWith.length > 0 && `${who(rodeWith)} rode with you.`,
    faded.length > 0 && `${who(faded)} faded you.`,
    followed && `You ${followed.how} ${nameOf(followed.memberId)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}
/** whose names go into the ticket: with me first, then against me */
export const namesOf = ({rodeWith, faded}: BetCompany) => [...rodeWith, ...faded].map(nameOf);
