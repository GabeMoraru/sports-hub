<!-- One player's line: name on the left, over and under on two flaps. A line offered one way is one wide flap, not a pair
     with a hole in it. No `market`: a blank row, loading. `withStat`: names the statistic too (search results). -->
<script lang="ts">
  import {isOnSlip, toggleSelection} from '../../../app/betSlip.svelte.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {selectionLabel, STAT_NAMES} from '../../../model/labels.ts';
  import type {Game, Selection} from '../../../model/types.ts';
  import Flap from '../Flap.svelte';
  import FlapPair from '../FlapPair.svelte';
  import {isOneWay, type PropMarket} from './propsView.ts';

  let {market, game, withStat = false}: {market: PropMarket | null; game: Game; withStat?: boolean} = $props();

  const team = $derived(market && [game.home, game.away].find((one) => one.id === market.prop.teamId));
  const detail = $derived(
    [team?.abbreviation, withStat && market && STAT_NAMES[market.prop.stat]].filter(Boolean).join(', '),
  );
  const labelOf = (selection: Pick<Selection, 'side' | 'line'>) =>
    market
      ? selectionLabel({kind: 'playerProp', side: selection.side, line: selection.line, prop: market.prop}, game)
      : '';
</script>

<div class="row">
  <div class="player">
    {#if market}
      <span class="name">{market.prop.playerName}</span>
      <span class="detail">{detail}</span>
    {/if}
  </div>
  <div class="flaps">
    {#if market && isOneWay(market)}
      {const [only] = $derived(market.selections)}
      <Flap
        {market}
        selection={only}
        label={labelOf(only)}
        isPicked={isOnSlip(market.id, only.side)}
        isDisabled={hub.isOffline}
        onclick={() => toggleSelection(market.id, only.side)}
      />
    {:else}
      <FlapPair
        {market}
        sides={['over', 'under']}
        labelOf={(side) =>
          market ? labelOf(market.selections.find((one) => one.side === side) ?? {side, line: null}) : 'Loading'}
      />
    {/if}
  </div>
</div>

<style>
  .row {
    display: grid;
    grid-template-columns: 1fr var(--prop-flaps);
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    box-shadow: var(--shadow-groove);
  }
  .player {
    display: grid;
    gap: 2px;
    min-width: 0;
    min-height: 38px;
    align-content: center;
  }
  .name {
    font: var(--font-team);
    font-stretch: var(--width-figure);
    overflow-wrap: anywhere;
  }
  .detail {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  /* a shared pair stands one over the other; a player's two sides stand side by side */
  .flaps :global(.pair) {
    grid-template-columns: 1fr 1fr;
  }
</style>
