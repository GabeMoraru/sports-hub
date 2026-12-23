<!-- What everyone has been up to. It stands under the first screen, so its stories (FeedList.svelte) load after what is on it.
     Null: loading. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import type {FeedItem} from '../../../model/types.ts';
  import EmptyState from '../EmptyState.svelte';
  import SectionHeading from '../SectionHeading.svelte';

  let {items, now}: {items: FeedItem[] | null; now: number} = $props();
</script>

{#snippet waiting()}<p>Loading what everyone is on.</p>{/snippet}

<SectionHeading title="What everyone’s up to" />
{#if hub.groupParlays?.length}
  {#await import('../group/GroupCards.svelte') then { default: GroupCards }}<GroupCards />{/await}
{/if}
{#if items === null}
  {@render waiting()}
{:else if !items.length}
  <EmptyState title="Quiet so far" text="Shared bets, big wins and bad beats show up here." />
{:else}
  {#await import('./FeedList.svelte')}
    {@render waiting()}
  {:then { default: FeedList }}
    <FeedList {items} {now} />
  {:catch}
    <p>This couldn’t load. Open the app again once you’re online.</p>
  {/await}
{/if}

<style>
  p {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>
