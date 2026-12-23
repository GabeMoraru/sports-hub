/* How the interface names people in a sentence. */
import {hub, memberById} from '../../app/hub.svelte.ts';

/** never "You": beside my own name, or where the sentence is made for a third person */
export const usernameOrSomeone = (memberId: string) => memberById(memberId)?.username ?? 'Someone';
export const nameOf = (memberId: string) => (memberId === hub.memberId ? 'You' : usernameOrSomeone(memberId));

const meFirst = (memberIds: readonly string[]) =>
  [...new Set(memberIds)].sort((a, b) => Number(b === hub.memberId) - Number(a === hub.memberId));
/** "moose", "moose and zed", "moose and 2 others", me first */
export function namesOf(memberIds: readonly string[]): string {
  const unique = meFirst(memberIds);
  if (unique.length <= 2) return unique.map(nameOf).join(' and ');
  return `${nameOf(unique[0])} and ${unique.length - 1} others`;
}
/** every one of them: "You, moose and zed" */
export function allNamesOf(memberIds: readonly string[]): string {
  const names = meFirst(memberIds).map(nameOf);
  return [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ');
}
