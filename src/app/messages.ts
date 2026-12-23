/* What the interface says when a bet or a call is refused. One sentence, plain words, what to do next. */
import {serverNow} from './clock.svelte.ts';
import {dayKey} from './days.ts';
import {CallError} from './hubSource.ts';
import type {CallCode} from './hubSource.ts';

export const CALL_MESSAGES: Record<CallCode, string> = {
  marketSuspended: 'This line is suspended right now. Try again in a moment.',
  marketClosed: 'This line is closed. It can’t be bet any more.',
  oddsChanged: 'The odds changed before your bet was placed.',
  notEnoughChips: 'You don’t have enough chips for that.',
  stakeTooSmall: 'The smallest bet is 25 chips.',
  gameLimit: 'That goes over the limit for one game: 250 chips.',
  liveGameLimit: 'That goes over the live limit for one game: 100 chips.',
  bothSides: 'You already have the other side of this one.',
  sameGameParlay:
    'A same game parlay is two picks from one game, before it starts. Take one off, or bet them as singles.',
  sameGameTied:
    'These two nearly always win or lose together, so they can’t share a parlay. Swap one, or keep them as singles.',
  sameGameUnpriced: 'These two can’t be priced together. Swap one for a parlay, or bet them as singles.',
  tooManyLegs: 'A parlay holds 6 picks at most.',
  noBoostsLeft: 'You’ve used all your boosts this week.',
  allInUsed: 'You’ve used your All In this week.',
  bettingClosed: 'Betting is closed for this week.',
  notAMember: 'Sign in and pick a username first.',
  usernameTaken: 'That username is taken. Try another.',
  usernameNotAllowed: 'Use 3 to 16 letters, numbers or underscores.',
  alreadySignedUp: 'This Google account has signed up before. Ask whoever runs Sports Hub to let you back in.',
  signUpsFull: 'Sign-ups are full right now.',
  pickLocked: 'That game is closed for picks.',
  noOtherSide: 'This one is only offered one way, so it can’t be faded.',
  groupParlayGone: 'This group parlay is over: its first game started, or its last pick came off.',
  groupNotOn: 'Only the people with a pick on a group parlay can bet it. Tail one of them instead.',
  groupParlayLocked: 'It’s locked. Nothing on it changes now.',
  groupGameTaken: 'Someone has a pick on that game already. Pick another game.',
  groupParlayOpen: 'You’re building one already. Lock it, or take your pick back, before you start another.',
  groupParlaysFull: 'That’s all the group parlays for this week.',
  groupTooShort: 'It takes 3 picks to lock it.',
  groupNotStarter: 'Only whoever started it can lock it.',
  usernameChangedRecently: 'You can change your username once every 7 days. Try again later.',
  tooManyRequests: 'Too many tries. Wait a minute, then try again.',
  offline: 'No connection. Nothing was confirmed: try again.',
  unknown: 'Something went wrong. Try again.',
};

/** in the slip's way, whatever the server would say */
export const OFFLINE_SLIP = 'You’re offline. Your picks stay here until you’re back.';
/** nothing has been sent yet */
export const ODDS_MOVED = 'The odds have changed since you picked.';
export const LIVE_PRICES_QUIET = 'Waiting for live prices. Try again in a moment.';

/** "on Tuesday, January 5", or "today at 4:15 PM" */
function when(at: number): string {
  const date = new Date(at);
  if (dayKey(at) === dayKey(serverNow()))
    return `today at ${date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}`;
  return `on ${date.toLocaleDateString([], {weekday: 'long', month: 'long', day: 'numeric'})}`;
}

/** the words for a failed call */
export function callMessage(error: unknown): string {
  if (!(error instanceof CallError)) return CALL_MESSAGES.unknown;
  const {code, retryAt} = error;
  if (code === 'usernameChangedRecently' && retryAt && retryAt > serverNow())
    return `You can change your username again ${when(retryAt)}.`;
  return CALL_MESSAGES[code];
}
