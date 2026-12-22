<!-- The Plate while it is played: what it is, my place, and everyone who plays for it. Once it is won, seeing by whom comes
     first. -->
<script lang="ts">
  import {crownHidden} from '../../app/crowning.ts';
  import {hub} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {plateHidden, plateTable} from '../../app/plate.ts';
  import {isMySeasonHeld} from '../../app/unseenResults.svelte.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import CrownWaiting from '../parts/crowning/CrownWaiting.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import PlateTable from '../parts/plate/PlateTable.svelte';
  import PlateWaiting from '../parts/plate/PlateWaiting.svelte';
  import {HOW_IT_COUNTS, myPlaceWords, PLATE_RULE, WHO_PLAYS} from '../parts/plate/plateWords.ts';
  import ResultsFirst from '../parts/ResultsFirst.svelte';
  import TableSkeleton from '../parts/table/TableSkeleton.svelte';

  const table = $derived(plateTable());
  const hiddenId = $derived(plateHidden());
  const place = $derived(table ? myPlaceWords(table.rows, hub.memberId) : '');
</script>

<Screen id="plate" title="The Plate" onback={() => navigator.pop()}>
  {#if !hub.plate || !hub.members || !hub.week}
    <TableSkeleton />
  {:else if isMySeasonHeld()}
    <ResultsFirst what="The Plate" />
  {:else if hiddenId}
    {#if crownHidden()}<CrownWaiting seasonId={hiddenId} />{:else}<PlateWaiting seasonId={hiddenId} />{/if}
  {:else if table}
    <header>
      <h2>{place ? `${place}${table.isLive ? ' as it stands' : ''}` : PLATE_RULE}</h2>
      <p>{place ? `${PLATE_RULE} ` : ''}{HOW_IT_COUNTS}</p>
    </header>
    <PlateTable rows={table.rows} />
  {:else}
    <EmptyState title="No Plate right now" text="It starts with the playoffs. {WHO_PLAYS}" />
  {/if}
</Screen>

<style>
  header {
    margin-bottom: var(--space-5);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
  }
  p {
    margin-top: var(--space-1);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
