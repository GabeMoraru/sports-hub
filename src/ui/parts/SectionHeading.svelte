<!-- A section's heading, with an optional note or button at its right (`aside`). -->
<script lang="ts">
  import type {Snippet} from 'svelte';

  let {title, aside}: {title: string; aside?: Snippet} = $props();
</script>

<div class="sectionHeading">
  <h2>{title}</h2>
  {#if aside}<div class="aside">{@render aside()}</div>{/if}
</div>

<style>
  .sectionHeading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    margin: var(--space-6) 0 var(--space-3);
  }
  h2 {
    font: var(--font-headline);
  }
  .aside {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
</style>
