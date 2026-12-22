<!-- Under the board on the way in: what this is, and the one next step. In iPhone Safari that is Add to Home Screen,
     because the Home Screen app keeps a sign-in of its own; signing in here stays possible. Inside another app it is the
     way out to a real browser. Someone whose session ended
     is told so instead of being introduced again. -->
<script lang="ts">
  import {copyThisPage, thisPageInRealBrowser} from '../../../app/browser.ts';
  import {firstRun, firstRunSaved, signInWasLeft, startSignIn} from '../../../app/firstRun.svelte.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {account} from '../../../app/account.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {isAndroid, isAppleTouchDevice, isHomeScreenApp} from '../../../kit/platform.ts';
  import {pulse, rise, slideOnResize} from '../../../kit/transitions.ts';
  import {openHomeScreenGuide} from '../../sheets/index.ts';
  import {takeFocus} from './takeFocus.ts';

  // someone signed out comes back to where they were signed in: never sent to install first
  const isReturning = firstRunSaved.value.hasBeenMember;
  const way = $derived(isReturning && firstRun.way === 'installFirst' ? 'signInHere' : firstRun.way);
  const hasSeenGuide = $derived(firstRunSaved.value.hasSeenHomeScreenGuide);
  // a sign-in that left the page and came back refused reports here
  const problem = $derived(firstRun.signInProblem || (firstRun.isSigningIn ? '' : account.message));
  const signInLabel = $derived(firstRun.isSigningIn ? 'Waiting for Google…' : 'Sign in with Google');

  const next =
    isHomeScreenApp() && isAppleTouchDevice()
      ? 'Next you pick a username, the name everyone sees. Did that in Safari already? The same Google account brings it back.'
      : 'Next you pick a username. That’s the name everyone sees, not the one on your Google account.';
  const browserName = isAndroid() ? 'your browser' : 'Safari';
  /** the app around the page took no notice: said once there has been time to leave */
  const STILL_HERE_AFTER_MS = 1500;
  let isStillHere = $state(false);
  let copied = $state<'no' | 'yes' | 'refused'>('no');
  const copyLink = async () => (copied = (await copyThisPage()) ? 'yes' : 'refused');
  function showGuide() {
    firstRunSaved.value.hasSeenHomeScreenGuide = true;
    void openHomeScreenGuide();
  }
</script>

{#snippet signInAnyway(label: string)}
  <button class="button quiet" id="signInHere" disabled={firstRun.isSigningIn} onclick={startSignIn}>
    <span {@attach pulse(signInLabel + label)}>{firstRun.isSigningIn ? signInLabel : label}</span>
  </button>
{/snippet}

<svelte:window onpageshow={(event) => event.persisted && signInWasLeft()} />

<div class="opening" {@attach slideOnResize}>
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

    {#if way === 'leaveThisApp' || way === 'switchToSafari'}
      <p class="why">
        {way === 'leaveThisApp'
          ? `Google won’t sign you in inside another app. Open this page in ${browserName}.`
          : 'Safari is the easiest way to put this on your iPhone’s Home Screen. Open this page there, then sign in.'}
      </p>
      <a
        class="button primary"
        id="openInRealBrowser"
        href={thisPageInRealBrowser()}
        onclick={() => afterPaced(STILL_HERE_AFTER_MS, () => (isStillHere = true))}
      >
        Open in {browserName}
      </a>
      <div class={[way === 'switchToSafari' && 'pair']}>
        <button class="button" id="copyLink" onclick={copyLink}>Copy the link</button>
        {#if way === 'switchToSafari'}{@render signInAnyway('Sign in here')}{/if}
      </div>
      <div role="status">
        {#if copied === 'yes'}
          <p class="why" in:rise>Copied. Open {browserName} and paste it in the address bar.</p>
        {:else if copied === 'refused'}
          <p class="why" in:rise>Couldn’t copy it. In {browserName}, go to <b>{location.host}</b></p>
        {:else if isStillHere}
          <p class="why" in:rise>
            Still here? Look in this app’s own menu for “Open in {isAndroid() ? 'browser' : 'Safari'}”, or copy the
            link.
          </p>
        {/if}
      </div>
    {:else if way === 'installFirst'}
      {#key hasSeenGuide}
        <p class="why" in:rise>
          {hasSeenGuide
            ? 'Added it? Close this, open Sports Hub from your Home Screen and sign in there.'
            : 'Add it first, then sign in. The Home Screen app doesn’t share Safari’s sign-in, so you’d have to do it twice.'}
        </p>
      {/key}
      <div class={[hasSeenGuide && 'pair']}>
        <button class={['button', !hasSeenGuide && 'primary']} id="addToHomeScreen" onclick={showGuide}>
          <span {@attach pulse(hasSeenGuide)}>{hasSeenGuide ? 'Show me again' : 'Add to Home Screen'}</span>
        </button>
        {@render signInAnyway(hasSeenGuide ? 'Sign in here' : 'Stay in Safari and sign in')}
      </div>
      {#if hasSeenGuide}
        <p class="why" in:rise>
          Not in the menu? You’re in another app’s window: tap its compass to open Safari first.
        </p>
      {/if}
    {:else}
      <button class="button primary" id="signInWithGoogle" disabled={firstRun.isSigningIn} onclick={startSignIn}>
        <span {@attach pulse(signInLabel)}>{signInLabel}</span>
      </button>
      {#if !isReturning}
        <p class="why">{next}</p>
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
  .actions,
  .actions > div {
    display: grid;
    gap: var(--space-3);
  }
  .actions > .pair {
    grid-template-columns: 1fr 1fr;
  }
  .why {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  a.button {
    text-decoration: none;
  }
  b {
    color: var(--color-text);
    -webkit-user-select: all;
    user-select: all;
  }
  .quiet {
    min-height: var(--tap-min);
    background: none;
  }
</style>
