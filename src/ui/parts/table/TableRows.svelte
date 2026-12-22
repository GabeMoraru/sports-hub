<!-- The board both tables are posted on: a head of column names, then a row per member that opens them. Rows travel
     when places change. My row stays in sight: it holds at the top or the foot of the screen when the list scrolls past
     it. `lineAfter`: draws the playoff cutoff under that many rows. `columns`: the grid the head and every row share. -->
<script lang="ts" generics="Row extends {memberId: string}">
  import type {Snippet} from 'svelte';
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../../app/navigation.ts';
  import {travel} from './travel.ts';

  let {
    rows,
    columns,
    lineAfter = null,
    lineLabel = '',
    labelOf,
    head,
    row: rowContent,
  }: {
    rows: readonly Row[];
    columns: string;
    lineAfter?: number | null;
    lineLabel?: string;
    /** the whole row in words, for a screen reader */
    labelOf: (row: Row) => string;
    head: Snippet;
    row: Snippet<[Row, number]>;
  } = $props();

  type Entry = {key: string; row: Row | null; index: number};
  const entries = $derived.by(() => {
    const all: Entry[] = rows.map((row, index) => ({key: row.memberId, row, index}));
    if (lineAfter !== null) all.splice(lineAfter, 0, {key: 'playoff cutoff', row: null, index: -1});
    return all;
  });
  const open = (memberId: string) =>
    memberId === hub.memberId ? openTab('profile') : navigator.push({screen: 'member', memberId});
</script>

<div class="board" style:--columns={columns}>
  <div class="head" aria-hidden="true">{@render head()}</div>
  <ol>
    {#each entries as { key, row, index } (key)}
      <li
        class={[row ? 'member' : 'line', row?.memberId === hub.memberId && 'mine', index === lineAfter && 'first']}
        animate:travel
      >
        {#if row}
          <button onclick={() => open(row.memberId)} aria-label={labelOf(row)}>{@render rowContent(row, index)}</button>
        {:else}
          <span>Playoff cutoff</span><span class="lineLabel">{lineLabel}</span>
        {/if}
      </li>
    {/each}
  </ol>
</div>

<style>
  .head,
  button {
    display: grid;
    grid-template-columns: var(--columns);
    align-items: center;
    column-gap: var(--space-2);
  }
  .head {
    padding: 0 var(--space-1) var(--space-2);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    background: var(--color-background);
  }
  .member {
    box-shadow: var(--shadow-groove);
  }
  .member.first {
    box-shadow: none;
  }
  /* mine is never lost in a long table. The scroller's own padding already keeps it clear of the bar and the foot */
  .mine {
    position: sticky;
    z-index: 2;
    top: 0;
    bottom: calc(-1 * var(--space-6));
    margin-inline: calc(-1 * var(--space-2));
    padding-inline: var(--space-2);
    border-radius: var(--radius-small);
    background: var(--color-surface-raised);
    box-shadow: var(--shadow-raised);
  }
  button {
    width: 100%;
    min-height: 52px;
    padding: var(--space-1);
    border: 0;
    border-radius: var(--radius-small);
    background: none;
    text-align: left;
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  button:active {
    background: var(--color-surface-pressed);
  }
  @media (hover: hover) {
    button:hover {
      background: var(--color-surface);
    }
    .mine button:hover {
      background: var(--color-surface-pressed);
    }
  }
  .line {
    display: flex;
    justify-content: space-between;
    padding: var(--space-2) var(--space-1);
    border-top: 3px solid var(--color-text);
    font: var(--font-caption);
    color: var(--color-text);
  }
  .lineLabel {
    color: var(--color-text-muted);
  }
</style>
