<!-- Settings: the account (when the backend is on), my username, Add to Home Screen (its demo, again), and about. -->
<script lang="ts">
  import appConfig from '../../../app.config.ts';
  import {account, signInWithGoogle, signOut, signOutAnyway} from '../../app/account.ts';
  import {me} from '../../app/hub.svelte.ts';
  import {canAddToHomeScreen} from '../../kit/platform.ts';
  import {pulse, rise} from '../../kit/transitions.ts';
  import Icon from '../parts/Icon.svelte';
  import {openHomeScreenGuide, openScoring, openTerms, openUsername} from './index.ts';

  const homeScreenGuideLabel = canAddToHomeScreen() ? 'Add to Home Screen' : 'Home Screen guide';
</script>

{#if account.available}
  <p class="groupLabel">Account</p>
  <ul class="group">
    <li>
      {#if account.signedIn}
        <div class="groupRow" {@attach pulse(account.signedIn)}>
          <Icon name="person" /><span class="email">{account.email}</span>
        </div>
      {/if}
    </li>
    <li>
      {#if account.signedIn}
        <button class="groupRow danger" id="signOut" disabled={account.busy} onclick={signOut}>Sign out</button>
      {:else}
        <button class="groupRow" id="signIn" disabled={account.busy} onclick={signInWithGoogle}>
          <Icon name="person" />Sign in with Google
          <span class="detail">Sync your devices</span>
        </button>
      {/if}
    </li>
  </ul>
  {#if account.message}
    <p class="message" role="status" in:rise>{account.message}</p>
  {/if}
  {#if account.signOutWouldLoseChanges}
    <ul class="group" in:rise>
      <li>
        <button class="groupRow danger" id="signOutAnyway" disabled={account.busy} onclick={signOutAnyway}>
          Sign out anyway
        </button>
      </li>
    </ul>
  {/if}
{/if}

{#if me()}
  <ul class="group">
    <li>
      <button class="groupRow" id="openUsername" onclick={openUsername}>
        <Icon name="pencil" />Username<span class="detail name">{me()?.username}</span>
      </button>
    </li>
  </ul>
{/if}

<!-- always: in Safari it is the way to add the app; anywhere else (the Home Screen app, a desktop) the demo watched again -->
<ul class="group">
  <li>
    <button class="groupRow" id="openHomeScreenGuide" onclick={openHomeScreenGuide}>
      <Icon name="share" />{homeScreenGuideLabel}<span class="detail"><Icon name="chevron" /></span>
    </button>
  </li>
</ul>

<p class="groupLabel">About</p>
<ul class="group">
  <li>
    <button class="groupRow" id="openSeasonRules" onclick={openScoring}>
      <Icon name="standings" />How the season works<span class="detail"><Icon name="chevron" /></span>
    </button>
  </li>
  <li>
    <button class="groupRow" id="openTermsFromSettings" onclick={openTerms}>
      <Icon name="help" />Betting terms<span class="detail"><Icon name="chevron" /></span>
    </button>
  </li>
</ul>
<p class="about"><strong>{appConfig.name}</strong> {appConfig.description}</p>

<style>
  .email {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .name {
    overflow-wrap: anywhere;
  }
  .danger {
    color: var(--color-danger);
  }
  .message {
    margin: calc(var(--space-4) * -1) var(--space-4) var(--space-5);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .about {
    margin: calc(var(--space-3) * -1) var(--space-4) var(--space-5);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .about strong {
    display: block;
    color: var(--color-text);
  }
  .detail {
    font: var(--font-callout);
    text-align: right;
  }
</style>
