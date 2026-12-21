<!-- A trophy as a still print, where there is no WebGL: the same art, without the light. -->
<script lang="ts">
  import {drawTrophy, loadTrophyFonts, type TrophyPiece} from '../../scenes/trophyArt.ts';
  import {layoutCase, OUTLINES} from '../../scenes/trophyShapes.ts';
  import type {CasePiece} from '../../scenes/trophyCase.ts';

  let {pieces, places, width}: {pieces: readonly CasePiece[]; places: number; width: number} = $props();
  const layout = $derived(layoutCase(width, places));
  const print = (piece: TrophyPiece) => (canvas: HTMLCanvasElement) => {
    void loadTrophyFonts().then(() => {
      const {ink} = drawTrophy(piece);
      [canvas.width, canvas.height] = [ink.width, ink.height];
      canvas.getContext('2d')?.drawImage(ink, 0, 0);
    });
  };
</script>

{#each pieces as piece (piece.id)}
  {const place = $derived(piece.place === null ? layout.ticket : layout.places[piece.place])}
  {const outline = $derived(OUTLINES[piece.shape])}
  <canvas
    {@attach print(piece)}
    style:left="{place.x - place.width / 2}px"
    style:top="{place.y - (place.width * outline.height) / outline.width / 2}px"
    style:width="{place.width}px"
  ></canvas>
{/each}

<style>
  canvas {
    position: absolute;
  }
</style>
