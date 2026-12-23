<!-- The feed as stories, newest first, a few at a time. -->
<script lang="ts">
  import {betOfItem} from '../../../app/homeWeek.ts';
  import {rise} from '../../../kit/transitions.ts';
  import {feedStories} from '../../../model/feedStories.ts';
  import type {FeedItem} from '../../../model/types.ts';
  import FeedStory from './FeedStory.svelte';

  let {items, now}: {items: FeedItem[]; now: number} = $props();

  const PAGE = 6;
  let limit = $state(PAGE);
  const stories = $derived(feedStories(items, betOfItem));
</script>

<ul>
  {#each stories.slice(0, limit) as story, index (story.id)}
    <li in:rise={{delay: (index % PAGE) * 30}}><FeedStory {story} {now} /></li>
  {/each}
</ul>
{#if stories.length > limit}
  <button class="button" id="olderFeed" onclick={() => (limit += PAGE)}>Show older</button>
{/if}

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .button {
    width: 100%;
    margin-top: var(--space-2);
  }
</style>
