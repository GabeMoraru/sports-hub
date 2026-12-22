<!-- Notifications on this device, in every state they can be in (app/notifications.svelte.ts). What they are is said here
     before the phone asks its own question, because an iPhone asks only once. -->
<script lang="ts">
  import {notifications, notificationsState} from '../../app/notifications.svelte.ts';
  import {
    choosePushKind,
    sendTestNotification,
    turnOffNotifications,
    turnOnNotifications,
  } from '../../app/push/device.svelte.ts';
  import {hub} from '../../app/hub.svelte.ts';
  import {haptic} from '../../kit/haptics.ts';
  import {isAndroid, isAppleTouchDevice} from '../../kit/platform.ts';
  import {rise} from '../../kit/transitions.ts';
  import {PUSH_KIND_WORDS} from '../parts/notifications/pushWords.ts';
  import {reprint} from '../parts/reprint.ts';
  import Switch from '../parts/Switch.svelte';
  import {openHomeScreenGuide} from './index.ts';

  const current = $derived(notificationsState());
  /** asking and offline are the same page as off, its button waiting */
  const page = $derived(current === 'asking' || current === 'offline' ? 'off' : current);
  const isIphone = isAppleTouchDevice();
  const phone = isIphone ? 'iPhone' : isAndroid() ? 'phone' : 'browser';

  const turnOnLabel = $derived(
    notifications.step === 'question'
      ? `Answer your ${phone}’s question`
      : notifications.step === 'saving'
        ? 'Turning on…'
        : 'Turn on notifications',
  );
  const beforeAsking = $derived(
    current === 'offline'
      ? 'You’re offline. You can turn them on once you’re back.'
      : notifications.permission === 'granted'
        ? `Your ${phone} allows them already.`
        : isIphone
          ? current === 'asking'
            ? 'Choose Allow to get them.'
            : 'Your iPhone asks next, and only once. Choose Allow.'
          : `Your ${phone} asks next. Choose Allow.`,
  );
  const testLabel = $derived(notifications.test === 'sending' ? 'Sending…' : 'Send a test');
</script>

{#snippet problem()}
  {#if notifications.problem}
    {#key notifications.problem}<p class="problem" role="alert" in:rise>{notifications.problem}</p>{/key}
  {/if}
{/snippet}

{#key page}
  <div class="page" in:rise>
    {#if page === 'off'}
      <p class="lead">Your {phone} can tell you when something is waiting for you here.</p>
      <ul class="kinds">
        {#each PUSH_KIND_WORDS as { kind, label, note } (kind)}
          <li><strong>{label}</strong><span>{note}</span></li>
        {/each}
      </ul>
      <p class="soft">Nothing that asks you to bet. You pick which ones once they’re on.</p>
      <div class="foot">
        {@render problem()}
        <button
          class="button primary"
          id="turnOnNotifications"
          disabled={current === 'offline'}
          aria-disabled={current === 'asking' || undefined}
          onclick={turnOnNotifications}
        >
          <span {@attach reprint(turnOnLabel)}>{turnOnLabel}</span>
        </button>
        <p class="soft" {@attach reprint(beforeAsking)}>{beforeAsking}</p>
      </div>
    {:else if page === 'on'}
      <p class="lead">Notifications are on for this {phone}.</p>
      <ul class="switches">
        {#each PUSH_KIND_WORDS as { kind, label, note } (kind)}
          <li>
            <Switch
              id={'push-' + kind}
              {label}
              {note}
              isOn={notifications.choices[kind]}
              onchange={(isOn) => {
                haptic();
                void choosePushKind(kind, isOn);
              }}
            />
          </li>
        {/each}
      </ul>
      <div class="foot">
        {@render problem()}
        {#if hub.isOffline}
          <p class="soft" in:rise>You’re offline. Changes save once you’re back.</p>
        {:else if notifications.test === 'sent'}
          <p class="soft" role="status" in:rise>
            Sent. It should show in a few seconds.{isIphone ? ' If it doesn’t, a Focus may be holding it back.' : ''}
          </p>
        {/if}
        <button
          class="button"
          id="sendTestNotification"
          disabled={hub.isOffline}
          aria-disabled={notifications.test === 'sending' || undefined}
          onclick={sendTestNotification}
        >
          <span {@attach reprint(testLabel)}>{testLabel}</span>
        </button>
        <button class="button quiet" id="turnOffNotifications" onclick={turnOffNotifications}>
          Turn off notifications
        </button>
      </div>
    {:else if page === 'blocked'}
      <p class="lead">
        Notifications are off in your {phone}’s settings. {isIphone ? 'They can only be turned on there:' : ''}
      </p>
      {#if isIphone}
        <ol>
          <li>Open <b>Settings</b> on your iPhone</li>
          <li>Tap <b>Notifications</b>, then <b>Sports Hub</b></li>
          <li>Turn on <b>Allow Notifications</b></li>
        </ol>
        <p class="soft">Then come back here to finish.</p>
      {:else}
        <p class="soft">Allow notifications for this site there, then come back here to finish.</p>
      {/if}
    {:else if page === 'notOnHomeScreen'}
      <p class="lead">On an iPhone, notifications only reach apps on the Home Screen.</p>
      <p class="soft">Add Sports Hub there and open it from its icon. Then turn them on in this same place.</p>
      <div class="foot">
        <button class="button primary" id="addForNotifications" onclick={openHomeScreenGuide}>
          Add to Home Screen
        </button>
      </div>
    {:else if page === 'tooOld'}
      <p class="lead">Notifications need iOS 16.4 or later.</p>
      <p class="soft">
        To update, open <b>Settings</b> on your iPhone, then <b>General</b> and <b>Software Update</b>.
      </p>
    {:else if page === 'unsupported'}
      <p class="lead">This browser can’t show notifications.</p>
      <p class="soft">On an iPhone they work once Sports Hub is on the Home Screen. Everything else works here.</p>
    {:else if page === 'notYet'}
      <p class="lead">Sports Hub isn’t sending notifications right now.</p>
      <p class="soft">Your results still wait for you in the app.</p>
    {:else}
      <p class="soft">Checking this {phone}…</p>
    {/if}
  </div>
{/key}

<style>
  .page,
  .foot,
  ul {
    display: grid;
    gap: var(--space-3);
  }
  .foot {
    margin-top: var(--space-3);
  }
  ul,
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .lead {
    font: var(--font-body);
    text-wrap: pretty;
  }
  .soft {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .kinds li {
    display: grid;
    gap: 2px;
  }
  .kinds strong {
    font: var(--font-headline);
  }
  .kinds span {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .switches {
    gap: var(--space-4);
  }
  ol {
    display: grid;
    gap: var(--space-2);
    padding-left: var(--space-5);
    list-style: decimal;
    font: var(--font-body);
  }
  b {
    font-weight: 650;
    color: var(--color-text);
  }
  .quiet {
    min-height: var(--tap-min);
    background: none;
  }
</style>
