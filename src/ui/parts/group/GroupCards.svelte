<!-- The group parlays being built or still to be bet, a row each: whose, how far, until when, and what it pays on a flap. A
     tap opens it. `most`: how many before the rest are asked for. -->
<script lang="ts">
  import {currentGroupParlays, type GroupView} from '../../../app/groupParlays.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {fold, reorder} from '../../../kit/transitions.ts';
  import {formatPrice} from '../../../model/odds.ts';
  import Face from '../Face.svelte';
  import FlapCard from '../FlapCard.svelte';
  import {reprint} from '../reprint.ts';
  import {createTicker} from '../ticker.svelte.ts';
  import {groupLine, groupTitle} from './groupWords.ts';

  let {most = 3}: {most?: number} = $props();
  const ticker = createTicker(20_000);
  const parlays = $derived(currentGroupParlays(ticker.now));
  let isWhole = $state(false);
  const FACES = 3;
  const open = ({id}: GroupView) => navigator.push({screen: 'groupParlay', groupParlayId: id});
</script>

{#if parlays.length}
  <ul transition:fold>
    {#each isWhole ? parlays : parlays.slice(0, most) as view (view.id)}
      <li animate:reorder in:fold out:fold>
        <button class="card" onclick={() => open(view)}>
          <span class="faces" aria-hidden="true">
            {#each view.contributorIds.slice(-FACES) as memberId (memberId)}<Face {memberId} size="small" />{/each}
          </span>
          <span class="words">
            <strong>{groupTitle(view)}</strong>
            <span {@attach reprint(groupLine(view, ticker.now))}>{groupLine(view, ticker.now)}</span>
          </span>
          <span class="flap"><FlapCard face={{upper: null, lower: formatPrice(view.price)}} /></span>
        </button>
      </li>
    {/each}
  </ul>
  {#if !isWhole && parlays.length > most}
    <button class="more" onclick={() => (isWhole = true)}>All {parlays.length} group parlays</button>
  {/if}
{/if}

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .card {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: calc(66 * var(--pt));
    padding: var(--space-2) 0;
    border: 0;
    background: none;
    box-shadow: var(--shadow-groove);
    color: var(--color-text);
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .card:active,
  .more:active {
    opacity: 0.7;
  }
  .faces {
    display: grid;
    flex: none;
  }
  /* on top of each other, like a stack of slips */
  .faces > :global(*) {
    grid-area: 1 / 1;
  }
  .faces > :global(:nth-child(2)) {
    margin: 8px 0 0 13px;
  }
  .faces > :global(:nth-child(3)) {
    margin: 16px 0 0 26px;
  }
  .words {
    display: grid;
    flex: 1;
    gap: 2px;
    min-width: 0;
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  strong {
    font: var(--font-headline);
    color: var(--color-text);
    overflow-wrap: anywhere;
  }
  .flap {
    flex: none;
    width: calc(82 * var(--pt));
  }
  .more {
    width: 100%;
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 650;
    color: var(--color-text);
    text-align: left;
  }
</style>
