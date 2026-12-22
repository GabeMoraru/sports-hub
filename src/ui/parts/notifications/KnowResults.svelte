<!-- One quiet line once a bet is accepted: the only time notifications are offered, once on this device. The button opens
     the sheet that says what they are; the phone's own question comes from there. -->
<script lang="ts">
  import {onDestroy} from 'svelte';
  import {isOfferingNotifications, notifications, notificationsState} from '../../../app/notifications.svelte.ts';
  import {endOffer, offerShown} from '../../../app/push/device.svelte.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {openNotifications} from '../../sheets/index.ts';
  import Icon from '../Icon.svelte';
  import {reprint} from '../reprint.ts';

  const isOn = $derived(notificationsState() === 'on');
  const isShown = $derived(isOfferingNotifications());
  $effect(() => {
    if (isShown) offerShown();
  });
  // the slip was left: that was an answer too
  onDestroy(() => notifications.offer === 'showing' && endOffer());
</script>

{#if isShown}
  <div class="offer" in:fold|global out:fold>
    <p role="status" {@attach reprint(isOn)}>
      {isOn ? 'Notifications are on.' : 'Know when your results are in.'}
    </p>
    {#if !isOn}
      <button class="more" id="offerNotifications" onclick={openNotifications}>Notify me</button>
    {/if}
    <button class="barButton" aria-label="Dismiss" onclick={endOffer}><Icon name="close" /></button>
  </div>
{/if}

<style>
  .offer {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  p {
    flex: 1;
    min-width: 0;
    text-wrap: pretty;
  }
  .more {
    flex: none;
    min-height: var(--tap-min);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    font: var(--font-team);
    color: var(--color-text);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .more:active {
    background: var(--color-surface-pressed);
  }
</style>
