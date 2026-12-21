<!-- This week, by what may be seen: settled records while bankrolls are hidden (blank flaps, mine aside), then everyone's
     bankroll. `areTurned` with rows still in the old order is the middle of the reveal: chips first, places after. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {MIN_STAKE} from '../../../model/limits.ts';
  import type {WeekRow} from '../../../model/table.ts';
  import FlapCard from '../FlapCard.svelte';
  import MemberName from './MemberName.svelte';
  import TableRows from './TableRows.svelte';
  import {chipsFace, count, placeFace, recordText, riffleBankrolls, rifflePlaces} from './tableFaces.ts';

  let {rows, chipsOf, isClosed}: {rows: WeekRow[]; chipsOf: (memberId: string) => number | null; isClosed: boolean} =
    $props();

  const bankrolls = $derived(rows.flatMap((row) => chipsOf(row.memberId) ?? []));
  const record = (row: WeekRow) =>
    isClosed
      ? row.canCount && row.record
        ? recordText(row.record)
        : ''
      : row.won + row.lost + row.pushed
        ? recordText({wins: row.won, losses: row.lost, ties: row.pushed})
        : '';
  function note(row: WeekRow) {
    if (!isClosed) return row.open ? `${row.open} open` : '';
    if (row.riding) return `${row.riding.toLocaleString()} riding`;
    if (row.chips !== null && row.chips < MIN_STAKE) return 'Busted';
    return row.canCount ? '' : 'Too few bets to count';
  }
  function labelOf(row: WeekRow) {
    const chips = chipsOf(row.memberId);
    return [
      memberById(row.memberId)?.username ?? 'Member',
      row.place === null ? 'no place yet' : `${row.isTied ? 'tied for ' : ''}place ${row.place}`,
      record(row),
      note(row),
      chips === null ? 'bankroll hidden' : count(chips, 'chip'),
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<TableRows {rows} columns="40px minmax(0, 1fr) auto 66px" {labelOf}>
  {#snippet head()}
    <span>Place</span><span></span><span>{isClosed ? 'Against all' : 'Bets'}</span><span class="right">Bankroll</span>
  {/snippet}
  {#snippet row(row, index)}
    <span class="flap">
      <FlapCard
        face={placeFace(row.place, row.isTied, row.memberId === hub.memberId)}
        riffle={rifflePlaces}
        size="row"
      />
    </span>
    <MemberName memberId={row.memberId} note={note(row)} />
    <span class="record">{record(row)}</span>
    <span class="flap">
      <FlapCard face={chipsFace(chipsOf(row.memberId))} riffle={riffleBankrolls(bankrolls, index)} size="row" />
    </span>
  {/snippet}
</TableRows>

<style>
  .flap {
    display: block;
    height: 36px;
  }
  .record {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
    text-align: right;
  }
  .right {
    text-align: right;
  }
</style>
