/* What to say about a username while it is being typed. The rule is the model's (`usernameProblem`); this only finds the
   words for the reason. Whether a name is taken only the server says, once it is asked for (`callMessage`). */
import {usernameProblem} from '../model/username.ts';

export const LONGEST_USERNAME = 16;
const SHORTEST_USERNAME = 3;

export interface UsernameHint {
  text: string;
  /** false while the name is only unfinished: a hint, not a mistake */
  isMistake: boolean;
}

/** null: the name follows the rules */
export function usernameHint(username: string): UsernameHint | null {
  if (/\s/.test(username)) return {text: 'No spaces. An underscore works: big_moose.', isMistake: true};
  if (/[^A-Za-z0-9_]/.test(username)) return {text: 'Letters, numbers and underscores only.', isMistake: true};
  if (username.length > LONGEST_USERNAME)
    return {text: `${LONGEST_USERNAME} characters at most. This is ${username.length}.`, isMistake: true};
  if (username.length < SHORTEST_USERNAME) return {text: '3 to 16 letters, numbers or underscores.', isMistake: false};
  if (!usernameProblem(username)) return null;
  if (!/[A-Za-z0-9]/.test(username)) return {text: 'Use at least one letter or number.', isMistake: true};
  return {text: 'That name is reserved. Try another.', isMistake: true};
}
