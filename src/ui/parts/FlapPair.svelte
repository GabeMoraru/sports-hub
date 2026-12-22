<!-- Both sides of one market, one flap over the other, under a single shutter when it is suspended. `labelOf`: what each
     side bets, for a screen reader. No `market`: two blank flaps. Home and over, by convention, take the lower and the
     upper: `sides` says which goes first. -->
<script lang="ts">
  import {isOnSlip, toggleSelection} from '../../app/betSlip.svelte.ts';
  import {hub} from '../../app/hub.svelte.ts';
  import type {Market, SelectionSide} from '../../model/types.ts';
  import Flap from './Flap.svelte';
  import Shutter from './Shutter.svelte';

  let {
    market,
    sides,
    labelOf,
    postDelay,
  }: {
    market: Market | null;
    sides: readonly SelectionSide[];
    labelOf: (side: SelectionSide) => string;
    postDelay?: number;
  } = $props();

  const isSuspended = $derived(!!market && market.status !== 'open');
</script>

<div class="pair">
  {#each sides as side, index (side)}
    <Flap
      {market}
      selection={market?.selections.find((one) => one.side === side)}
      label={labelOf(side)}
      isPicked={!!market && isOnSlip(market.id, side)}
      isDisabled={hub.isOffline}
      hasOwnShutter={false}
      postDelay={postDelay === undefined ? undefined : postDelay + index * 45}
      onclick={() => market && toggleSelection(market.id, side)}
    />
  {/each}
  {#if isSuspended}<Shutter word="Suspended" />{/if}
</div>

<style>
  .pair {
    position: relative;
    display: grid;
    gap: var(--space-1);
  }
</style>
