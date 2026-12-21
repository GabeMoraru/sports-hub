<!-- The enamel plate a reveal happens on, with a bulb behind every hole. Fills its parent. `engine` is handed out once
     the wall is measured, and again if it is resized; its rows and columns are LAMP_PITCH_PX apart from the top left. -->
<script lang="ts" module>
  export const LAMP_PITCH_PX = 8;
  export const wallColumnsFor = (width: number) => Math.ceil(width / LAMP_PITCH_PX);
</script>

<script lang="ts">
  import {createLampWall, type LampWallEngine} from './lampWall.ts';

  let {engine = $bindable()}: {engine?: LampWallEngine | null} = $props();

  let width = $state(0);
  let height = $state(0);
  // one more than fits: the outer bulbs are cut by the edge, and the side columns stay in the page's gutter
  const columns = $derived(wallColumnsFor(width));
  const rows = $derived(Math.ceil(height / LAMP_PITCH_PX));

  function wall(canvas: HTMLCanvasElement) {
    if (!columns || !rows) return;
    const made = createLampWall(canvas, {columns, rows});
    engine = made;
    return () => {
      made.dispose();
      engine = null;
    };
  }
</script>

<div
  class="wall"
  aria-hidden="true"
  style:--pitch="{LAMP_PITCH_PX}px"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <canvas
    style:width="{columns * LAMP_PITCH_PX}px"
    style:height="{rows * LAMP_PITCH_PX}px"
    style:left="{(width - columns * LAMP_PITCH_PX) / 2}px"
    {@attach wall}
  ></canvas>
  <div class="plate" style:background-position-x="{(width - columns * LAMP_PITCH_PX) / 2}px"></div>
</div>

<style>
  .wall {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--color-lamp-off);
  }
  canvas {
    position: absolute;
    top: 0;
    image-rendering: pixelated;
  }
  .plate {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(
      circle at 50% 50%,
      transparent calc(var(--pitch) * 0.36),
      var(--color-background) calc(var(--pitch) * 0.44)
    );
    background-size: var(--pitch) var(--pitch);
  }
</style>
