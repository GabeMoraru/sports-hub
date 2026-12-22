<!-- The cup where there is no WebGL: the trophy case's own print of it, standing where the real one would. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {drawTrophy, loadTrophyFonts} from '../../scenes/trophyArt.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import type {CupPlace} from '../../scenes/crowning.ts';

  let {season, place, onshown}: {season: number; place: () => CupPlace; onshown: () => void} = $props();
  let at = $state<CupPlace>({y: 0, height: 0});
  onMount(() => {
    at = place();
    onshown();
  });
  const {width, height} = OUTLINES.champion;
  const print = (canvas: HTMLCanvasElement) => {
    const words = [`S${season}`];
    void loadTrophyFonts().then(() => {
      const {ink} = drawTrophy({id: 'champion', shape: 'champion', finish: 'gold', words}, 600);
      [canvas.width, canvas.height] = [ink.width, ink.height];
      canvas.getContext('2d')?.drawImage(ink, 0, 0);
    });
  };
</script>

<canvas
  {@attach print}
  style:top="{at.y - at.height / 2}px"
  style:height="{at.height}px"
  style:width="{(at.height * width) / height}px"
></canvas>

<style>
  canvas {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
  }
</style>
