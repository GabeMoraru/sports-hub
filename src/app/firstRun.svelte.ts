/* The way in: from a shared link to a first bet. Welcome.svelte shows whatever `welcomeStep()` says; null means the app
   itself is on screen (src/App.svelte).
     waiting   we don't know yet who this is
     opening   what this is, the way into a browser that can sign in, Add to Home Screen, sign in
     choosing  pick a username
     posted    the name is on the board
     practice  one practice ticket, offered once and never again
   The first three follow the session. `posted` and `practice` come after someone is already a member, so they are held
   here, in memory: a relaunch in the middle of them opens the app. */
import {untrack} from 'svelte';
import {persisted} from '../kit/persisted.svelte.ts';
import {addReloadGuard} from '../kit/update.ts';
import {account, signOut} from './account.ts';
import {wayIn} from './browser.ts';
import {callMessage, createProfile, hub, signIn} from './hub.svelte.ts';
import {CallError} from './hubSource.ts';
import {navigator} from './navigation.ts';

/* iOS gives the Home Screen app its own storage, and Firebase keeps a session there: nothing from Safari reaches it, not
   the session and not what is saved here. So the order is Home Screen, then sign in (Opening.svelte), and whoever signed
   in in Safari first signs in once more, with the same account, and lands in the app as a member. */
export type WelcomeStep = 'waiting' | 'opening' | 'choosing' | 'posted' | 'practice';

const flag = (saved: unknown, name: string) => (saved as Record<string, unknown> | null)?.[name] === true;
/** what this device (and then the account) remembers about the way in */
export const firstRunSaved = persisted('firstRun', 1, (saved) => ({
  /** someone was a member here: signed out now, they lost their session and need no introduction */
  hasBeenMember: flag(saved, 'hasBeenMember'),
  hasSeenHomeScreenGuide: flag(saved, 'hasSeenHomeScreenGuide'),
  hasSeenPractice: flag(saved, 'hasSeenPractice'),
}));

export const firstRun = $state({
  /** what this browser allows */
  way: wayIn(),
  /** where a new member is, once the session alone no longer says so */
  stage: null as null | 'claiming' | 'posted' | 'practice',
  /** the name just claimed, as typed */
  username: '',
  isSigningIn: false,
  /** what went wrong, said beside the button it is about */
  signInProblem: '',
  usernameProblem: '',
});

export function welcomeStep(): WelcomeStep | null {
  if (firstRun.stage === 'claiming') return 'choosing';
  if (firstRun.stage) return firstRun.stage;
  if (hub.status === 'signedOut') return 'opening';
  if (hub.status === 'choosingUsername') return 'choosing';
  return hub.status === 'loading' ? 'waiting' : null;
}

// a new build must not reload the page away from under someone's first minute
addReloadGuard(() => firstRun.stage !== null);

$effect.root(() => {
  $effect(() => {
    if (hub.status !== 'ready') return;
    firstRun.isSigningIn = false;
    if (!untrack(() => firstRunSaved.value.hasBeenMember)) firstRunSaved.value.hasBeenMember = true;
  });
});

/** Opens Google. What comes back is the session's to say; this only says when nothing did. */
export async function startSignIn() {
  firstRun.isSigningIn = true;
  firstRun.signInProblem = '';
  try {
    await signIn();
    // signed in: the session is about to say so, and the button stays busy until it does
    if (account.signedIn || hub.status !== 'signedOut') return;
    // refused, with a reason; or the Google window was closed, which is not an error
    firstRun.signInProblem = account.message || 'Sign-in wasn’t finished. Try again when you’re ready.';
  } catch (error) {
    const isOffline = error instanceof CallError && error.code === 'offline';
    firstRun.signInProblem = isOffline
      ? 'No connection. Try again once you’re back online.'
      : 'Couldn’t sign in. Try again.';
  }
  firstRun.isSigningIn = false;
}
/** the page came back from Google without an answer (the back button restores it as it was left) */
export function signInWasLeft() {
  if (hub.status === 'signedOut' && !account.signedIn) firstRun.isSigningIn = false;
}

const FULL = 'Sign-ups are full right now. Ask whoever sent you the link to make room, then try again.';
export async function claimUsername(username: string, usePhoto: boolean) {
  firstRun.usernameProblem = '';
  firstRun.stage = 'claiming';
  try {
    await createProfile(username, usePhoto);
  } catch (error) {
    // the answer got lost but the name went through: the session already says member
    if ((hub.status as string) !== 'ready') {
      firstRun.stage = null;
      firstRun.usernameProblem =
        error instanceof CallError && error.code === 'signUpsFull'
          ? FULL
          : error instanceof CallError && error.code === 'offline'
            ? 'No connection. Try again once you’re back online.'
            : callMessage(error);
      return;
    }
  }
  firstRun.username = username;
  firstRun.stage = 'posted';
}

/** signs out, to come back with another Google account */
export async function useAnotherAccount() {
  firstRun.usernameProblem = '';
  await signOut();
}

export const canPractice = () => !firstRunSaved.value.hasSeenPractice;
export function startPractice() {
  if (!canPractice()) return finishFirstRun();
  // remembered as it opens, so it never comes twice, whatever happens next
  firstRunSaved.value.hasSeenPractice = true;
  firstRun.stage = 'practice';
}
/** on to the first bet: the odds board, with Home beneath it */
export function finishFirstRun() {
  firstRunSaved.value.hasSeenPractice = true;
  navigator.resetTo({screen: 'home'}, {screen: 'odds'});
  firstRun.stage = null;
}
