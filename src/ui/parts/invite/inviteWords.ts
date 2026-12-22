/* What a small season is like, by how many are in it: true to playWeek and playoffSize (src/model/season.ts). */
import type {Member} from '../../../model/types.ts';

/** from here on Home stops asking; Settings always can */
const ENOUGH_MEMBERS = 6;
export const isFewMembers = (members: readonly Member[] | null) => !!members && members.length < ENOUGH_MEMBERS;

export function inviteWords(count: number): {title: string; text: string} {
  if (count <= 1)
    return {
      title: 'Nobody to beat yet',
      text: 'On your own, every week that counts is a win by forfeit. Send someone the link.',
    };
  if (count === 2)
    return {title: 'Just the two of you', text: 'Every week is head to head, and so is the playoff final.'};
  if (count === 3)
    return {title: 'Three in, one short', text: 'With a fourth playing, the playoffs get semifinals and a final.'};
  return {title: `${count} are in`, text: 'The playoffs take four. The more who play, the harder that is.'};
}
