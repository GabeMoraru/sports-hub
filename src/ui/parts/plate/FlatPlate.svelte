<!-- The Plate where there is no WebGL: the trophy case's own print of it, lying where the real one would. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {drawTrophy, loadTrophyFonts, type TrophyPiece} from '../../scenes/trophyArt.ts';

  let {piece, place, onshown}: {piece: TrophyPiece; place: () => {y: number; width: number}; onshown: () => void} =
    $props();
  let at = $state({y: 0, width: 0});
  onMount(() => {
    at = place();
    onshown();
  });
  const print = (canvas: HTMLCanvasElement) => {
    void loadTrophyFonts().then(() => {
      const {ink} = drawTrophy(piece, 600);
      [canvas.width, canvas.height] = [ink.width, ink.height];
      canvas.getContext('2d')?.drawImage(ink, 0, 0);
    });
  };
</script>

<canvas {@attach print} style:top="{at.y}px" style:width="{at.width}px"></canvas>

<style>
  canvas {
    position: absolute;
    left: 50%;
    transform: translate(-50%, -50%);
  }
</style>
