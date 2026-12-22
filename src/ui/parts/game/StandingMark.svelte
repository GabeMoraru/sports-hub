<!-- How a pick is doing, in words with an up or down mark: "Covering by 0.5", "Needs 12 more". `isOnPaper`: printed in
     ticket ink instead of the signal colors. -->
<script lang="ts">
  import {pulse} from '../../../kit/transitions.ts';
  import type {Standing} from './standingWords.ts';

  let {standing, isOnPaper = false}: {standing: Standing; isOnPaper?: boolean} = $props();
</script>

{#if standing.words}
  <span class={['standing', standing.tone, isOnPaper && 'onPaper']} {@attach pulse(standing.words)}>
    {#if standing.tone === 'ahead' || standing.tone === 'behind'}
      <svg viewBox="0 0 9 8" aria-hidden="true"><path d="M4.5 0 9 8H0z" /></svg>
    {/if}
    {standing.words}
  </span>
{/if}

<style>
  .standing {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: var(--font-team);
    font-stretch: var(--width-figure);
    color: var(--color-text-muted);
    white-space: nowrap;
  }
  svg {
    flex: none;
    width: 9px;
    height: 8px;
    fill: currentColor;
  }
  .behind svg {
    rotate: 180deg;
  }
  .ahead {
    color: var(--color-success);
  }
  .behind {
    color: var(--color-warm);
  }
  .onPaper {
    color: var(--color-paper-ink);
  }
</style>
