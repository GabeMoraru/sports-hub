<!-- One line when the server is out of reach: what is on screen is a copy, and from when. Nothing otherwise. -->
<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import {fold} from '../../kit/transitions.ts';

  const time = (at: number) => new Date(at).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
  const isShown = $derived(hub.isOffline || hub.isStale);
</script>

{#if isShown}
  <p class="problem" role="status" transition:fold|global>
    {hub.isOffline ? 'You’re offline.' : 'Getting the latest prices.'}
    {hub.updatedAt ? `Showing prices from ${time(hub.updatedAt)}.` : ''}
    {hub.isOffline ? 'Betting reopens when you’re back.' : ''}
  </p>
{/if}

<style>
  .problem {
    padding: var(--space-1) var(--space-1) var(--space-3);
  }
</style>
