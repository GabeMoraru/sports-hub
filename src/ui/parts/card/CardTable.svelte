<!-- The week's card: who has read the games best, most right picks first. A long run is worn beside the name. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {cardStandings, type PlacedCardRow} from '../../../model/dailyCardRules.ts';
  import FlapCard from '../FlapCard.svelte';
  import MemberName from '../table/MemberName.svelte';
  import {placeFace, rifflePlaces} from '../table/tableFaces.ts';
  import TableRows from '../table/TableRows.svelte';
  import RunLamps from './RunLamps.svelte';

  const rows = $derived(cardStandings(hub.cardTable?.rows ?? []).filter(({memberId}) => memberById(memberId)));
  const labelOf = ({memberId, place, isTied, right, wrong, run}: PlacedCardRow) =>
    `${memberById(memberId)!.username}, ${isTied ? 'tied for ' : ''}place ${place}, ${right} of ${right + wrong} right, a run of ${run}`;
</script>

{#if rows.length}
  <TableRows {rows} columns="40px minmax(0, 1fr) auto 3em" {labelOf}>
    {#snippet head()}
      <span>Place</span><span></span><span>Right</span><span class="right">Run</span>
    {/snippet}
    {#snippet row({memberId, place, isTied, right, wrong, run})}
      <span class="flap">
        <FlapCard face={placeFace(place, isTied, memberId === hub.memberId)} riffle={rifflePlaces} size="row" />
      </span>
      <span class="name"><MemberName {memberId} /><RunLamps {run} /></span>
      <span class="figure">{right} of {right + wrong}</span>
      <span class="figure right">{run}</span>
    {/snippet}
  </TableRows>
{:else}
  <p>Nobody has a pick decided yet this week.</p>
{/if}

<style>
  .flap {
    display: block;
    height: calc(36 * var(--pt));
  }
  .name {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
  }
  .figure {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
    text-align: right;
    white-space: nowrap;
  }
  .right {
    text-align: right;
  }
  p {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>
