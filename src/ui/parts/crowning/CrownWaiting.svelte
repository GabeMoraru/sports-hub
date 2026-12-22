<!-- A season is decided and I have not seen by whom: the cup stands in the dark, and a tap goes to its engraving. It says
     that there is a champion, never who. -->
<script lang="ts">
  import {seasonNumber} from '../../../app/crowning.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import Icon from '../Icon.svelte';

  let {seasonId}: {seasonId: string} = $props();
  const {width, height, layers} = OUTLINES.champion;
  const rimId = $props.id();
</script>

<button class="crown" id="seeCrown" onclick={() => navigator.push({screen: 'crowning', seasonId})}>
  <svg viewBox="-4 -4 {width + 8} {height + 8}" aria-hidden="true">
    <defs>
      <linearGradient id={rimId} x1="0" x2="1">
        <stop offset="0" class="lit" />
        <stop offset=".3" class="unlit" />
        <stop offset=".72" class="unlit" />
        <stop offset="1" class="lit" />
      </linearGradient>
    </defs>
    {#each layers as layer (layer)}<path d={layer} stroke="url(#{rimId})" />{/each}
  </svg>
  <span class="words">
    <span class="title">Season {seasonNumber(seasonId)} has a champion</span>
    <span class="text">Watch the name go on the cup</span>
  </span>
  <Icon name="chevron" />
</button>

<style>
  .crown {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    width: 100%;
    min-height: 124px;
    margin: var(--space-2) 0 var(--space-5);
    padding: var(--space-3) var(--space-4);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-seam);
    box-shadow: var(--shadow-recess);
    color: var(--color-text);
    text-align: left;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  .crown:active {
    transform: scale(0.98);
  }
  .crown > svg:first-child {
    flex: none;
    height: 100px;
  }
  path {
    fill: var(--color-seam);
    fill-rule: evenodd;
    stroke-width: 3;
  }
  .lit {
    stop-color: var(--color-accent-strong);
  }
  .unlit {
    stop-color: color-mix(in srgb, var(--color-accent) 28%, var(--color-seam));
  }
  .words {
    flex: 1;
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .title {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
  }
  .text {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>
