<!-- A screen whose code is still on its way (laterScreens.svelte.ts): its bar and its way back, at once. Only a tap in the
     first moments of a first visit ever finds it. -->
<script lang="ts">
  import Screen from '../../kit/ui/Screen.svelte';
  import {awaitLaterScreens, later} from '../laterScreens.svelte.ts';

  let {onback}: {onback?: () => void} = $props();
  $effect(awaitLaterScreens);
</script>

<Screen id="coming" title="Loading" {onback}>
  {#if later.hasFailed}<p class="failure" role="alert">This needs a connection the first time it opens.</p>{/if}
</Screen>

<style>
  .failure {
    color: var(--color-text-muted);
  }
</style>
