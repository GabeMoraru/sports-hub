<!-- A week has gone final: a strip of the wall that tells it, with its number up. Opens the recap, and grows into its wall. -->
<script lang="ts">
  import {navigator} from '../../../app/navigation.ts';
  import {fold} from '../../../kit/transitions.ts';
  import type {KeptRecap} from '../../../model/keptRecap.ts';
  import Icon from '../Icon.svelte';
  import {createFlapGrid, fontsForFlaps, GRID_COLUMNS, INK} from '../recap/flapGrid.ts';
  import {drawWall} from '../recap/stillWall.ts';

  let {kept}: {kept: KeptRecap} = $props();
  const {seasonId, number} = $derived(kept);

  const ROWS = 15;
  const LETTERS = 9;
  let width = $state(0);
  const strip = (canvas: HTMLCanvasElement) => {
    if (!width) return;
    const words = `WEEK ${number}`;
    const [across, scale] = [width, Math.min(2, devicePixelRatio)];
    [canvas.width, canvas.height] = [across * scale, (across / GRID_COLUMNS) * ROWS * scale];
    let isGone = false;
    void fontsForFlaps().then(() => {
      if (isGone) return;
      const context = canvas.getContext('2d')!;
      context.scale(scale, scale);
      const grid = createFlapGrid(ROWS);
      grid.words(words, {middle: GRID_COLUMNS / 2, top: 3, width: 46, height: LETTERS}, INK.white);
      drawWall(context, grid.picture(), {left: 0, top: 0, width: across, rows: ROWS});
    });
    return () => void (isGone = true);
  };
</script>

<div class="waiting" in:fold>
  <button id="seeRecap" onclick={() => navigator.push({screen: 'recap', seasonId, number})}>
    <canvas {@attach strip} bind:clientWidth={width} style:aspect-ratio="{GRID_COLUMNS} / {ROWS}" aria-hidden="true"
    ></canvas>
    <span class="words">
      <span class="title">Week {number} is final</span>
      <span class="text">See the whole story</span>
      <Icon name="chevron" />
    </span>
  </button>
</div>

<style>
  .waiting {
    margin: var(--space-2) 0 var(--space-5);
  }
  button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--radius-flap);
    overflow: hidden;
    background: var(--color-surface);
    color: var(--color-text);
    text-align: left;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  button:active {
    transform: scale(0.98);
  }
  canvas {
    display: block;
    width: 100%;
    background: var(--color-seam);
    view-transition-name: recap-wall;
  }
  .words {
    position: relative;
    display: grid;
    gap: 1px;
    padding: var(--space-3) calc(var(--space-4) * 2 + 24px) var(--space-3) var(--space-4);
  }
  .words :global(svg.icon) {
    position: absolute;
    right: var(--space-4);
    top: 50%;
    translate: 0 -50%;
  }
  .title {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
  }
  .text {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
</style>
