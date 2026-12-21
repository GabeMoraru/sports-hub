<!-- A player prop as it is being counted: the player's number so far against the bet's, "18 of 24.5 points". `look`:
     'row' has the number in lamps with the words after it, 'stacked' has them above it (the right end of a row), and
     'printed' is plain type in the color around it, for paper and for a number that no longer moves. -->
<script lang="ts">
  import {pulse} from '../../kit/transitions.ts';
  import type {PropProgress} from '../../model/propProgress.ts';
  import LampDigits from './LampDigits.svelte';

  let {progress, look = 'row'}: {progress: PropProgress; look?: 'row' | 'stacked' | 'printed'} = $props();
</script>

{#if look === 'printed'}
  <span class="count printed" {@attach pulse(progress.value)}><b>{progress.value}</b> {progress.unit}</span>
{:else}
  <span class={['count', look]}>
    <LampDigits value={progress.value} label={String(progress.value)} />
    <span class="unit">{progress.unit}</span>
  </span>
{/if}

<style>
  .count {
    font: var(--font-caption);
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .stacked {
    display: flex;
    flex-direction: column-reverse;
    align-items: end;
    gap: 3px;
    text-align: right;
  }
  .unit {
    color: var(--color-text-muted);
  }
  .printed {
    justify-self: start;
    font: var(--font-callout);
    font-weight: 600;
    font-stretch: var(--width-figure);
  }
  b {
    font-weight: 800;
  }
</style>
