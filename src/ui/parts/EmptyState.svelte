<!-- Nothing here, and why: one short title, one sentence, and a next step only when there is one (`action`). -->
<script lang="ts">
  import type {Snippet} from 'svelte';

  let {title, text, action}: {title: string; text: string; action?: Snippet} = $props();
</script>

<div class="emptyState">
  <h2>{title}</h2>
  <p>{text}</p>
  {#if action}<div class="action">{@render action()}</div>{/if}
</div>

<style>
  .emptyState {
    padding: var(--space-6) var(--space-1);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
  }
  p {
    max-width: 34ch;
    margin-top: var(--space-1);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .action {
    margin-top: var(--space-5);
  }
</style>
