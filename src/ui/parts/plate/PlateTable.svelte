<!-- The Plate's table: everyone out of the bracket by their record over the playoff weeks, and this week's profit, blank
     until betting closes. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {profitIn, weekRows} from '../../../app/table.svelte.ts';
  import type {PlateRow} from '../../../model/plate.ts';
  import {recordWords, signed} from '../figures.ts';
  import FlapCard from '../FlapCard.svelte';
  import MemberName from '../table/MemberName.svelte';
  import {placeFace, profitFace, rifflePlaces} from '../table/tableFaces.ts';
  import TableRows from '../table/TableRows.svelte';

  let {rows}: {rows: readonly PlateRow[]} = $props();

  const week = $derived(weekRows());
  const recordOf = (row: PlateRow) => (row.wins + row.losses + row.ties ? recordWords(row) : '');
  const hasStarted = $derived(rows.some((row) => row.place !== null));
  const note = (row: PlateRow) => (hasStarted && row.place === null ? 'No counted week yet' : '');
  function labelOf(row: PlateRow) {
    const profit = profitIn(week, row.memberId);
    return [
      memberById(row.memberId)?.username ?? 'Member',
      row.place === null ? 'no place yet' : `place ${row.place}`,
      recordOf(row),
      note(row),
      profit === null ? 'this week hidden' : `${signed(profit)} chips this week`,
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<TableRows {rows} columns="40px minmax(0, 1fr) auto 66px" {labelOf}>
  {#snippet head()}
    <span>Place</span><span></span><span>Won-lost</span><span class="right">This week</span>
  {/snippet}
  {#snippet row(row)}
    <span class="flap">
      <FlapCard face={placeFace(row.place, false, row.memberId === hub.memberId)} riffle={rifflePlaces} size="row" />
    </span>
    <MemberName memberId={row.memberId} note={note(row)} />
    <span class="record">{recordOf(row)}</span>
    <span class="flap"><FlapCard face={profitFace(profitIn(week, row.memberId))} size="row" /></span>
  {/snippet}
</TableRows>

<style>
  .flap {
    display: block;
    height: calc(36 * var(--pt));
  }
  .record {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
    text-align: right;
    white-space: nowrap;
  }
  .right {
    text-align: right;
  }
</style>
