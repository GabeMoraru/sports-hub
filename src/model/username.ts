/* Usernames: chosen at sign-up, and changed later under the same rules. */

/** names nobody may hold, also with digits for letters or underscores in between */
const RESERVED = [
  'mod owner support staff official system commissioner house dealer bookie sportsbook espn google apple',
  'anonymous deleted unknown null undefined you me everyone nobody winner champion',
]
  .join(' ')
  .split(' ');
/** names of the app and of sportsbooks, not allowed anywhere in a username */
const PROTECTED = ['sportshub', 'draftkings', 'fanduel', 'betmgm', 'administrator', 'moderator'];
const LOOKALIKES: Record<string, string> = {'0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't'};

/** the document id under `usernames/`: two names that differ only in case are the same name */
export function usernameKey(username: string): string {
  return username.toLowerCase();
}

/** Two names with the same look are hard to tell apart on a screen: a capital i, an l and a 1, or an o and a zero. */
export function usernameLook(username: string): string {
  return usernameKey(username).replace(/[i1]/g, 'l').replaceAll('0', 'o');
}

/** Null when the username is fine. Whether it is taken only the server can say (`usernameTaken`). */
export function usernameProblem(username: string): 'usernameNotAllowed' | null {
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username) || !/[A-Za-z0-9]/.test(username)) return 'usernameNotAllowed';
  // Firestore keeps ids like __this__ for itself
  if (/^__.*__$/.test(username)) return 'usernameNotAllowed';
  const plain = usernameKey(username)
    .replaceAll('_', '')
    .replace(/[013457]/g, (digit) => LOOKALIKES[digit]);
  // "admin2" and "adm1n_jo" pose as one; "badminton" does not
  const isPosing = plain.startsWith('admin') || PROTECTED.some((name) => plain.includes(name));
  return isPosing || RESERVED.includes(plain) ? 'usernameNotAllowed' : null;
}
