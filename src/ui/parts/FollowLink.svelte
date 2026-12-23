<!-- "Tailing moose": whose pick a bet follows, and the way to them. Nothing for a bet that follows nobody's.
     `onopen`: before it goes there (a sheet closes). -->
<script lang="ts">
  import {followedBy} from '../../app/follows.ts';
  import {navigator} from '../../app/navigation.ts';
  import type {Bet} from '../../model/types.ts';
  import Face from './Face.svelte';
  import {followWords} from './followWords.ts';
  import Icon from './Icon.svelte';

  let {bet, onopen}: {bet: Pick<Bet, 'tailedBetId' | 'fadedBetId'>; onopen?: () => void} = $props();
  const followed = $derived(followedBy(bet));

  function open(memberId: string) {
    onopen?.();
    navigator.push({screen: 'member', memberId});
  }
</script>

{#if followed}
  <button class="followLink" onclick={() => open(followed.memberId)}>
    <Face memberId={followed.memberId} size="small" />
    <span>{followWords(bet)}</span>
    <Icon name="chevron" />
  </button>
{/if}

<style>
  .followLink {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-team);
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .followLink:active {
    opacity: 0.6;
  }
  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .followLink :global(.icon) {
    width: 16px;
    height: 16px;
    color: var(--color-text-faint);
  }
</style>
