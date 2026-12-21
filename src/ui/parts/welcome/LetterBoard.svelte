<!-- The big board as an element: `lines` from the top, one row each, `rows` tall; whatever changes turns over. As wide as
     its parent. `isStill`: drawn once, no turning (a miniature). A screen reader reads the lines as one image. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {boardHeight, createLetterBoard, type BoardLine} from './letterBoard.ts';

  let {lines, rows, isStill = false}: {lines: readonly BoardLine[]; rows: number; isStill?: boolean} = $props();

  let width = $state(0);
  const label = $derived(
    lines
      .map((line) => line.text)
      .filter(Boolean)
      .join('. '),
  );

  function board(canvas: HTMLCanvasElement) {
    const made = createLetterBoard(
      canvas,
      untrack(() => rows),
    );
    let isGone = false;
    $effect(() => {
      void width;
      made.layout(rows);
    });
    $effect(() => made.post(lines, {withoutMotion: isStill}));
    // the letters are drawn in the app's own face: again, once it is here (never, if it can't load: the system's stay)
    document.fonts.load('750 20px Archivo').then(
      () => !isGone && made.layout(rows),
      () => {},
    );
    return () => {
      isGone = true;
      made.dispose();
    };
  }
</script>

<div role="img" aria-label={label} bind:clientWidth={width}>
  <canvas style:height="{boardHeight(width, rows)}px" {@attach board}></canvas>
</div>

<style>
  canvas {
    width: 100%;
  }
</style>
