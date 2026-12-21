<!-- How far a member moved since last week's table: an arrow and the places, nothing when they stayed or are new. -->
<script lang="ts">
  let {rank, previousRank}: {rank: number; previousRank: number | null} = $props();
  const moved = $derived(previousRank === null ? 0 : previousRank - rank);
</script>

<span class={['move', moved < 0 && 'down']}>
  {#if moved}
    <svg viewBox="0 0 9 8" aria-hidden="true"><path d="M4.5 0 9 8H0z" /></svg>{Math.abs(moved)}
  {/if}
</span>

<style>
  .move {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    color: var(--color-success);
  }
  svg {
    width: 8px;
    height: 7px;
    fill: currentColor;
  }
  .down {
    color: var(--color-warm);
  }
  .down svg {
    rotate: 180deg;
  }
</style>
