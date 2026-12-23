/* How the interface names people in a sentence. */
import {hub, memberById} from '../../app/hub.svelte.ts';

export const nameOf = (memberId: string) =>
  memberId === hub.memberId ? 'You' : (memberById(memberId)?.username ?? 'Someone');

/** "moose", "moose and zed", "moose and 2 others", me first */
export function namesOf(memberIds: readonly string[]): string {
  const unique = [...new Set(memberIds)].sort((a, b) => Number(b === hub.memberId) - Number(a === hub.memberId));
  if (unique.length <= 2) return unique.map(nameOf).join(' and ');
  return `${nameOf(unique[0])} and ${unique.length - 1} others`;
}
