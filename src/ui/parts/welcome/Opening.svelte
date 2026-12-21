<!-- Under the board on the way in: what this is, and the one next step. In iPhone Safari that is Add to Home Screen,
     because the Home Screen app keeps a sign-in of its own; signing in here stays possible. Someone whose session ended
     is told so instead of being introduced again. -->
<script lang="ts">
  import {wayIn} from '../../../app/browser.ts';
  import {firstRun, firstRunSaved, signInWasLeft, startSignIn} from '../../../app/firstRun.svelte.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {account} from '../../../app/account.ts';
  import {pulse, rise} from '../../../kit/transitions.ts';
  import {openHomeScreenGuide} from '../../sheets/index.ts';
  import {takeFocus} from './takeFocus.ts';

  // someone signed out comes back to where they were signed in: never sent to install first
  const isReturning = firstRunSaved.value.hasBeenMember;
  const way = isReturning && wayIn() === 'installFirst' ? 'signInHere' : wayIn();
  const hasSeenGuide = $derived(firstRunSaved.value.hasSeenHomeScreenGuide);
  // a sign-in that left the page and came back refused reports here
  const problem = $derived(firstRun.signInProblem || (firstRun.isSigningIn ? '' : account.message));
  const signInLabel = $derived(firstRun.isSigningIn ? 'Waiting for Google…' : 'Sign in with Google');

  let copied = $state<'no' | 'yes' | 'refused'>('no');
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      copied = 'yes';
    } catch {
      copied = 'refused';
    }
  }
  function showGuide() {
    firstRunSaved.value.hasSeenHomeScreenGuide = true;
    void openHomeScreenGuide();
  }
</script>

<svelte:window onpageshow={(event) => event.persisted && signInWasLeft()} />

<div class="opening">
  <div class="say">
    {#if isReturning}
      <h1 tabindex="-1" {@attach takeFocus}>You’re signed out</h1>
      <p>Sign in again to get back to your bets. Everything you placed is still there.</p>
    {:else}
      <h1 tabindex="-1" {@attach takeFocus}>A sportsbook for friends and family</h1>
      <p>You bet chips, never money, at the prices real sportsbooks post.</p>
    {/if}
  </div>

  <div class="actions">
    {#if hub.isOffline}
      <p class="problem" role="status" in:rise>You’re offline. Signing in needs a connection.</p>
    {:else if problem}
      {#key problem}<p class="problem" id="signInProblem" role="alert" in:rise>{problem}</p>{/key}
    {/if}

    {#if way === 'openInSafari'}
      <p class="why">Google doesn’t allow signing in from inside another app. Open this page in Safari.</p>
      <button class="button primary" id="copyLink" onclick={copyLink}>Copy the link</button>
      {#if copied !== 'no'}
        <p class="why" role="status" in:rise>
          {copied === 'yes' ? 'Copied. Paste it into Safari.' : 'Couldn’t copy it. Use this app’s menu to open Safari.'}
        </p>
      {/if}
    {:else if way === 'installFirst'}
      {#key hasSeenGuide}
        <p class="why" in:rise>
          {hasSeenGuide
            ? 'Added it? Open Sports Hub from your Home Screen and sign in there.'
            : 'Add it first, then sign in. The Home Screen app doesn’t share Safari’s sign-in, so you’d have to do it twice.'}
        </p>
      {/key}
      <button class="button primary" id="addToHomeScreen" onclick={showGuide}>Add to Home Screen</button>
      <button class="button quiet" id="signInHere" disabled={firstRun.isSigningIn} onclick={startSignIn}>
        <span {@attach pulse(signInLabel)}>{firstRun.isSigningIn ? signInLabel : 'Stay in Safari and sign in'}</span>
      </button>
    {:else}
      <button class="button primary" id="signInWithGoogle" disabled={firstRun.isSigningIn} onclick={startSignIn}>
        <span {@attach pulse(signInLabel)}>{signInLabel}</span>
      </button>
      {#if !isReturning}
        <p class="why">Next you pick a username. That’s the name everyone sees, not the one on your Google account.</p>
      {/if}
    {/if}
  </div>
</div>

<style>
  .opening {
    display: grid;
    gap: var(--space-5);
  }
  .say {
    display: grid;
    gap: var(--space-2);
  }
  h1 {
    font: var(--font-title);
    text-wrap: balance;
  }
  .say p {
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .actions {
    display: grid;
    gap: var(--space-3);
  }
  .why {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .quiet {
    min-height: var(--tap-min);
    background: none;
  }
</style>
