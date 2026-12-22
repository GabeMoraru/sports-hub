<!-- The Plate is won and I have not seen by whom. It says that it is, never who. -->
<script lang="ts">
  import {seasonNumber} from '../../../app/crowning.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import Icon from '../Icon.svelte';

  let {seasonId}: {seasonId: string} = $props();
  const {layers} = OUTLINES.plate;
</script>

<button class="waiting" id="seePlateWon" onclick={() => navigator.push({screen: 'plateWon', seasonId})}>
  <svg viewBox="0 10 200 200" aria-hidden="true">
    {#each layers as layer (layer)}<path d={layer} />{/each}
    <circle cx="100" cy="110" r="66" />
  </svg>
  <span class="words">
    <span class="title">Season {seasonNumber(seasonId)}’s Plate is won</span>
    <span class="text">See whose name goes on it</span>
  </span>
  <Icon name="chevron" />
</button>

<style>
  .waiting {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    min-height: 88px;
    margin: var(--space-2) 0 var(--space-5);
    padding: var(--space-3) var(--space-4);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    color: var(--color-text);
    text-align: left;
    transition:
      transform var(--duration-fast) var(--ease-out),
      background-color var(--duration-fast) var(--ease-out);
  }
  .waiting:active {
    transform: scale(0.98);
    background: var(--color-surface-pressed);
  }
  .waiting > svg:first-child {
    flex: none;
    width: 60px;
  }
  path,
  circle {
    fill: var(--color-flap);
    stroke: var(--color-foil-silver);
    stroke-width: 5;
  }
  .words {
    flex: 1;
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .title {
    font: var(--font-headline);
    text-wrap: balance;
  }
  .text {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>
