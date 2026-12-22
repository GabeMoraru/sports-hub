<!-- The recap's wall where there is no WebGL: the beat's last picture, drawn once. -->
<script lang="ts">
  import {fade} from 'svelte/transition';
  import {REDUCED_FADE_MS} from '../../../kit/motion.ts';
  import type {WallFrame, WallSpace} from './beatPictures.ts';
  import {fontsForFlaps, GRID_COLUMNS} from './flapGrid.ts';
  import {drawWall} from './stillWall.ts';

  let {
    tell,
    covered,
    onshown,
  }: {tell: (space: WallSpace) => WallFrame[]; covered: {top: number; bottom: number}; onshown: () => void} = $props();
  let [width, height] = $state([0, 0]);

  const draw = (canvas: HTMLCanvasElement) => {
    if (!width || !height) return;
    const [flap, telling, {top, bottom}] = [width / GRID_COLUMNS, tell, covered];
    const rows = Math.ceil(height / flap);
    const scale = Math.min(2, devicePixelRatio);
    let isGone = false;
    void fontsForFlaps().then(() => {
      if (isGone) return;
      [canvas.width, canvas.height] = [width * scale, height * scale];
      const context = canvas.getContext('2d')!;
      context.scale(scale, scale);
      const space = {rows, top: Math.ceil(top / flap) + 1, bottom: Math.floor((height - bottom) / flap) - 1};
      drawWall(context, telling(space).at(-1)!.picture, {left: 0, top: 0, width, rows});
      onshown();
    });
    return () => void (isGone = true);
  };
</script>

<div class="still" bind:clientWidth={width} bind:clientHeight={height}>
  {#key tell}<canvas {@attach draw} in:fade={{duration: REDUCED_FADE_MS}}></canvas>{/key}
</div>

<style>
  .still,
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
