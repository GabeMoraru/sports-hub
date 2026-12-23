<!-- A trophy as a still print, where there is no WebGL: the same art, without the light. -->
<script lang="ts">
  import {onMount} from 'svelte';
  import {drawTrophy, loadTrophyFonts, type TrophyPiece} from '../../scenes/trophyArt.ts';
  import {HELD, layoutCase, type CaseCounts, type Place} from '../../scenes/caseLayout.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import type {CasePiece} from '../../scenes/trophyCase.ts';

  let {
    pieces,
    counts,
    width,
    heldId,
    onshown,
  }: {
    pieces: readonly CasePiece[];
    counts: CaseCounts;
    width: number;
    heldId: string | null;
    onshown: () => void;
  } = $props();
  onMount(() => onshown());
  const layout = $derived(layoutCase(width, counts));
  const print = (piece: TrophyPiece, place: Place) => (canvas: HTMLCanvasElement) => {
    void loadTrophyFonts().then(() => {
      const {ink} = drawTrophy(piece, Math.round(Math.max(place.width, HELD.width) * Math.min(2, devicePixelRatio)));
      [canvas.width, canvas.height] = [ink.width, ink.height];
      canvas.getContext('2d')?.drawImage(ink, 0, 0);
    });
  };
  /** held up as the scene holds it: bigger, over the middle of the case */
  const heldUp = (place: Place) =>
    `translate(${width / 2 - place.x}px, ${HELD.middle - place.y}px) scale(${HELD.width / place.width})`;
</script>

{#each pieces as piece (piece.id)}
  {const place = $derived(piece.place === null ? layout.ticket : layout.places[piece.place])}
  {const outline = $derived(OUTLINES[piece.shape])}
  <canvas
    {@attach print(piece, place)}
    class={[heldId === piece.id && 'held', heldId && heldId !== piece.id && 'dimmed']}
    style:transform={heldId === piece.id ? heldUp(place) : null}
    style:left="{place.x - place.width / 2}px"
    style:top="{place.y - (place.width * outline.height) / outline.width / 2}px"
    style:width="{place.width}px"
  ></canvas>
{/each}

<style>
  canvas {
    position: absolute;
    transition:
      transform var(--duration-base) var(--ease-out),
      opacity var(--duration-base) var(--ease-out);
  }
  .held {
    z-index: 1;
  }
  .dimmed {
    opacity: 0.12;
  }
  @media (prefers-reduced-motion: reduce) {
    canvas {
      transition: opacity 140ms var(--ease-out);
    }
  }
</style>
