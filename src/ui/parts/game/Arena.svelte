<!-- The game itself: the flap wall over a field, court or diamond (scenes/arena.ts), under the screen's own bar. The same
     picture drawn flat stands in until the 3D one is up, and for good without WebGL. `onleave`: whether it has scrolled
     away, so the screen's title can take over the score. -->
<script lang="ts">
  import {serverNow} from '../../../app/clock.svelte.ts';
  import {untrack} from 'svelte';
  import type {Game} from '../../../model/types.ts';
  import Stage from '../../../kit/stage/Stage.svelte';
  import type {ArenaLink} from '../../scenes/arena.ts';
  import {drawArenaStill} from '../../scenes/arenaStill.ts';
  import {arenaViewOf, momentBetween, spokenGame} from './arenaView.ts';

  let {game, onleave}: {game: Game; onleave: (isGone: boolean) => void} = $props();

  const SEEN_SHARE = 0.4;
  let isReady = $state(false);
  let barHeight = $state(0);
  // the hub sends a new copy of a game that hasn't changed: only a different picture counts
  const picture = $derived(JSON.stringify(arenaViewOf(game, serverNow())));
  const link: ArenaLink = {
    update: {view: untrack(() => JSON.parse(picture)), moment: null},
    topInset: 0,
    onUpdate: null,
    onReady: () => (isReady = true),
  };
  $effect.pre(() => {
    link.topInset = barHeight;
  });
  $effect(() => {
    const view = JSON.parse(picture) as ArenaLink['update']['view'];
    const before = link.update.view;
    if (JSON.stringify(before) === picture) return;
    link.update = {view, moment: momentBetween(before, view)};
    link.onUpdate?.(link.update);
  });

  const loadScene = () => import('../../scenes/arena.ts').then(({arenaScene}) => ({default: arenaScene(link)}));

  function still(canvas: HTMLCanvasElement) {
    $effect(() => {
      const view = JSON.parse(picture);
      const inset = barHeight;
      const draw = () => void drawArenaStill(canvas, view, inset).catch((error: unknown) => console.warn(error));
      const observer = new ResizeObserver(draw);
      observer.observe(canvas);
      return () => observer.disconnect();
    });
  }
  function watchLeaving(arena: HTMLElement) {
    // several entries can come at once, oldest first
    const observer = new IntersectionObserver((entries) => onleave(entries.at(-1)!.intersectionRatio < SEEN_SHARE), {
      threshold: [0, SEEN_SHARE],
    });
    observer.observe(arena);
    return () => observer.disconnect();
  }
</script>

<div class="arena" {@attach watchLeaving}>
  <div class="bar" bind:clientHeight={barHeight}></div>
  {#if !isReady}<canvas class="still" aria-hidden="true" {@attach still}></canvas>{/if}
  <div class={['live', isReady && 'ready']}>
    <Stage scene={loadScene} label={spokenGame(game, serverNow())}>
      {#snippet fallback()}<span class="stageFallback srOnly">{spokenGame(game, serverNow())}</span>{/snippet}
    </Stage>
  </div>
</div>
<!-- the score alone: a clock read out every few seconds would never let anyone listen to the rest -->
<p class="srOnly" role="status">
  {game.state === 'live' ? `${game.away.name} ${game.awayScore ?? 0}, ${game.home.name} ${game.homeScore ?? 0}` : ''}
</p>

<style>
  .arena {
    --bar: calc(var(--top-clear) + 52px);
    position: relative;
    height: calc(var(--bar) + clamp(196px, calc(var(--screen) * 0.32), 306px));
    margin: calc(var(--bar) * -1) calc(var(--page-gutter) * -1) 0;
    overflow: hidden;
    background: var(--color-seam);
    box-shadow: 0 1px 0 var(--color-seam);
  }
  .bar {
    position: absolute;
    inset: 0 0 auto;
    height: var(--bar);
    visibility: hidden;
  }
  .still,
  .live {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .live {
    opacity: 0;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .ready {
    opacity: 1;
  }
</style>
