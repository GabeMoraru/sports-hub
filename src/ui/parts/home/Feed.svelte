<!-- What everyone has been up to, newest first, a few at a time. Null: loading. -->
<script lang="ts">
  import {rise} from '../../../kit/transitions.ts';
  import type {FeedItem} from '../../../model/types.ts';
  import EmptyState from '../EmptyState.svelte';
  import SectionHeading from '../SectionHeading.svelte';
  import FeedRow from './FeedRow.svelte';

  let {items, now}: {items: FeedItem[] | null; now: number} = $props();

  const PAGE = 6;
  let limit = $state(PAGE);
  const shown = $derived((items ?? []).slice(0, limit));
</script>

<SectionHeading title="What everyone’s up to" />
{#if items === null}
  <p class="waiting">Loading what everyone is on.</p>
{:else if !items.length}
  <EmptyState title="Quiet so far" text="Shared bets, big wins and bad beats show up here." />
{:else}
  <ul>
    {#each shown as item, index (item.id)}
      <li in:rise={{delay: (index % PAGE) * 30}}><FeedRow {item} {now} /></li>
    {/each}
  </ul>
  {#if items.length > limit}
    <button class="button older" id="olderFeed" onclick={() => (limit += PAGE)}>Show older</button>
  {/if}
{/if}

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .waiting {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .older {
    width: 100%;
    margin-top: var(--space-2);
  }
</style>
