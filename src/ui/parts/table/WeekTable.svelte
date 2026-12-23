<!-- This week, by what may be seen: settled records while the others' profits are hidden (blank flaps), then everyone's
     profit. Profits with rows still in the old order are the middle of the reveal: numbers first, places after. -->
<script lang="ts">
  import {hub, memberById, recordAgainst} from '../../../app/hub.svelte.ts';
  import {rivalIds} from '../../../app/rival.svelte.ts';
  import {isMySeasonHeld} from '../../../app/unseenResults.svelte.ts';
  import {MIN_STAKE} from '../../../model/limits.ts';
  import type {WeekRow} from '../../../model/table.ts';
  import FlapCard from '../FlapCard.svelte';
  import MemberName from './MemberName.svelte';
  import TableRows from './TableRows.svelte';
  import {placeFace, profitFace, rifflePlaces, riffleProfits} from './tableFaces.ts';
  import {recordWords, seriesWords, signed} from '../figures.ts';

  let {
    rows,
    profitOf,
    isClosed,
  }: {rows: readonly WeekRow[]; profitOf: (memberId: string) => number | null; isClosed: boolean} = $props();

  const profits = $derived(rows.flatMap((row) => profitOf(row.memberId) ?? []));
  const record = (row: WeekRow) =>
    isClosed
      ? row.canCount && row.record
        ? recordWords(row.record)
        : ''
      : row.won + row.lost + row.pushed
        ? recordWords({wins: row.won, losses: row.lost, ties: row.pushed})
        : '';
  const isRival = ({memberId}: WeekRow) => rivalIds().includes(memberId);
  /** my series with them: nothing while it would tell how my last week went */
  const series = ({memberId}: WeekRow) =>
    memberId === hub.memberId || isMySeasonHeld() ? '' : seriesWords(recordAgainst(memberId));
  const note = (row: WeekRow) =>
    isClosed || !series(row) ? stateOf(row) || series(row) : [series(row), stateOf(row)].filter(Boolean).join(', ');
  function stateOf(row: WeekRow) {
    if (!isClosed) return row.open ? `${row.open} open` : '';
    if (row.riding) return `${row.riding.toLocaleString()} riding`;
    if (row.chips !== null && row.chips < MIN_STAKE) return 'Busted';
    return row.canCount ? '' : 'Too few bets to count';
  }
  function labelOf(row: WeekRow) {
    const profit = profitOf(row.memberId);
    return [
      memberById(row.memberId)?.username ?? 'Member',
      isRival(row) && 'your rival this week',
      row.place === null ? 'no place yet' : `${row.isTied ? 'tied for ' : ''}place ${row.place}`,
      record(row),
      note(row),
      profit === null ? 'profit hidden' : `${signed(profit)} chips`,
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<TableRows {rows} columns="40px minmax(0, 1fr) auto 66px" {labelOf}>
  {#snippet head()}
    <span>Place</span><span></span><span>{isClosed ? 'Won-lost' : 'Bets'}</span><span class="right">Profit</span>
  {/snippet}
  {#snippet row(row, index)}
    <span class="flap">
      <FlapCard
        face={placeFace(row.place, row.isTied, row.memberId === hub.memberId)}
        riffle={rifflePlaces}
        size="row"
      />
    </span>
    <MemberName memberId={row.memberId} mark={isRival(row) ? 'Rival' : ''} note={note(row)} />
    <span class="record">{record(row)}</span>
    <span class="flap">
      <FlapCard face={profitFace(profitOf(row.memberId))} riffle={riffleProfits(profits, index)} size="row" />
    </span>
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
  }
  .right {
    text-align: right;
  }
</style>
