<!-- The season's table as the last final week left it: place, who moved, record, my series against each, and how many
     games each is ahead of the playoff cutoff, or behind it. -->
<script lang="ts">
  import {hub, memberById, recordAgainst} from '../../../app/hub.svelte.ts';
  import type {SeasonRow, SeasonTable} from '../../../model/table.ts';
  import FlapCard from '../FlapCard.svelte';
  import MemberName from './MemberName.svelte';
  import MoveMark from './MoveMark.svelte';
  import TableRows from './TableRows.svelte';
  import {placeFace, rifflePlaces} from './tableFaces.ts';
  import {recordWords, signed} from '../figures.ts';

  let {table}: {table: SeasonTable} = $props();

  function series(memberId: string) {
    if (memberId === hub.memberId) return '';
    const {wins, losses, ties} = recordAgainst(memberId);
    if (wins + losses + ties === 0) return '';
    const score = recordWords({wins, losses, ties});
    return wins > losses ? `You lead ${score}` : wins < losses ? `You trail ${score}` : `Even at ${score}`;
  }
  const note = (row: SeasonRow) => (row.isShortOfWeeks ? 'Too few counted weeks' : series(row.memberId));
  const labelOf = (row: SeasonRow) =>
    [
      `Place ${row.rank}, ${memberById(row.memberId)?.username ?? 'Member'}`,
      table.hasStarted ? recordWords(row) : '',
      row.previousRank && row.previousRank !== row.rank
        ? `${row.previousRank > row.rank ? 'up' : 'down'} ${Math.abs(row.previousRank - row.rank)}`
        : '',
      row.gamesFromLine === null
        ? ''
        : `${Math.abs(row.gamesFromLine)} games ${row.isInPlayoffPosition ? 'ahead of' : 'behind'} the playoff cutoff`,
      note(row),
    ]
      .filter(Boolean)
      .join(', ');
</script>

<TableRows
  rows={table.rows}
  columns="40px 22px minmax(0, 1fr) auto calc(44 * var(--pt))"
  lineAfter={table.lineAfter}
  lineLabel="Top {table.seats} go through"
  {labelOf}
>
  {#snippet head()}
    <span>Place</span><span></span><span></span><span>Won-lost</span><span class="right">
      {table.hasStarted && table.lineAfter !== null ? 'Games ahead' : ''}
    </span>
  {/snippet}
  {#snippet row(row)}
    <span class="flap">
      <FlapCard
        face={placeFace(table.hasStarted ? row.rank : null, false, row.memberId === hub.memberId)}
        riffle={rifflePlaces}
        size="row"
      />
    </span>
    <MoveMark rank={row.rank} previousRank={row.previousRank} />
    <MemberName memberId={row.memberId} note={note(row)} />
    <span class="record">{table.hasStarted ? recordWords(row) : ''}</span>
    <span class={['line', !row.isInPlayoffPosition && 'out']}>
      {row.gamesFromLine === null ? '' : row.gamesFromLine === 0 ? '0' : signed(row.gamesFromLine)}
    </span>
  {/snippet}
</TableRows>

<style>
  .flap {
    display: block;
    height: calc(36 * var(--pt));
  }
  .record,
  .line {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
    text-align: right;
    white-space: nowrap;
  }
  .line {
    font: var(--font-callout);
    font-stretch: var(--width-figure);
  }
  .out {
    color: var(--color-text-muted);
  }
  .right {
    text-align: right;
  }
</style>
