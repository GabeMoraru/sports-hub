<!-- Settings: the account (when the backend is on), my username, notifications, an invitation, Add to Home Screen (its demo, again), and how it all works. -->
<script lang="ts">
  import {account, signInWithGoogle, signOut, signOutAnyway} from '../../app/account.ts';
  import {me} from '../../app/hub.svelte.ts';
  import {inviteAFriend, type InviteOutcome} from '../../app/invite.ts';
  import {notificationsState} from '../../app/notifications.svelte.ts';
  import {addThisApp, installPrompt} from '../../kit/installPrompt.svelte.ts';
  import {canAddToHomeScreen, isAndroid, isHomeScreenApp} from '../../kit/platform.ts';
  import {pulse, rise} from '../../kit/transitions.ts';
  import Icon from '../parts/Icon.svelte';
  import InviteResult from '../parts/invite/InviteResult.svelte';
  import {openHomeScreenGuide, openNotifications, openScoring, openTerms, openUsername} from './index.ts';

  // a server that sends none yet has nothing to offer
  const areNotificationsOffered = $derived(!['unknown', 'notYet'].includes(notificationsState()));
  let invited = $state<InviteOutcome | null>(null);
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

<ul class="group">
  {#if me()}
    <li>
      <button class="groupRow" id="openUsername" onclick={openUsername}>
        <Icon name="pencil" />Username<span class="detail name">{me()?.username}</span>
      </button>
    </li>
  {/if}
  {#if me() && areNotificationsOffered}
    <li in:rise>
      <button class="groupRow" id="openNotifications" onclick={openNotifications}>
        <Icon name="bell" />Notifications<span class="detail" {@attach pulse(notificationsState())}>
          {notificationsState() === 'on' ? 'On' : 'Off'}
        </span>
      </button>
    </li>
  {/if}
  <li>
    <button class="groupRow" id="inviteFromSettings" onclick={async () => (invited = await inviteAFriend())}>
      <Icon name="invite" />Invite a friend
    </button>
    <div class="invited"><InviteResult outcome={invited} /></div>
  </li>
  <!-- always: in Safari it is the way to add the app; anywhere else (the Home Screen app, a desktop) the demo watched again -->
  {#if !isAndroid()}
    <li>
      <button class="groupRow" id="openHomeScreenGuide" onclick={openHomeScreenGuide}>
        <Icon name="share" />{homeScreenGuideLabel}<span class="detail"><Icon name="chevron" /></span>
      </button>
    </li>
  {:else if !isHomeScreenApp()}
    <li>
      {#if installPrompt.isReady}
        <button class="groupRow" id="addThisApp" onclick={addThisApp}><Icon name="share" />Add to Home Screen</button>
      {:else}
        <p class="groupRow">To add this to your Home Screen, open your browser’s menu.</p>
      {/if}
    </li>
  {/if}
</ul>

<p class="groupLabel">How it works</p>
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
  .invited :global(p) {
    padding-bottom: var(--space-3);
  }
  .invited {
    padding-inline: var(--page-gutter);
  }
  .message {
    margin: calc(var(--space-4) * -1) 0 var(--space-5);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .detail {
    font: var(--font-callout);
    text-align: right;
  }
</style>
