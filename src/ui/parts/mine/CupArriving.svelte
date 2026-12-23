<!-- The cup as it was picked up in the crowning, a still picture of it at the very place it stood, coming down to where the
     trophy case holds a trophy up. It covers the moment the case takes to load. -->
<script lang="ts">
  import {fade} from 'svelte/transition';
  import {arrive, EASE} from '../../../kit/motion.ts';
  import {CUP_HEIGHT, HELD} from '../../scenes/caseLayout.ts';
  import {OUTLINES} from '../../scenes/trophyShapes.ts';
  import type {HandedOver} from './handedOver.ts';

  let {cup, width, oncomedown}: {cup: HandedOver; width: number; oncomedown: () => void} = $props();

  /** outline units to px, once held */
  const heldScale = HELD.width / OUTLINES.champion.width;
  const shrink = $derived((CUP_HEIGHT * heldScale) / cup.height);
  const comeDown = (holder: HTMLElement) => {
    holder.append(cup.picture);
    const {left, top, width: across, height} = holder.getBoundingClientRect();
    const column = holder.closest('.shell')?.getBoundingClientRect().left ?? 0;
    const x = column + cup.x - (left + across / 2);
    const y = cup.y - (top + height / 2);
    const coming = arrive(
      holder,
      [{transform: `translate(${x}px, ${y}px) scale(${1 / shrink})`}, {transform: 'none'}],
      {
        duration: 620,
        delay: 260,
        easing: EASE.screen,
        fill: 'backwards',
      },
    );
    if (coming) coming.finished.then(oncomedown, oncomedown);
    else oncomedown();
  };
</script>

<div
  class="picture"
  aria-hidden="true"
  {@attach comeDown}
  out:fade={{duration: 170}}
  style:width="{cup.x * 2 * shrink}px"
  style:height="{cup.height * 1.2 * shrink}px"
  style:left="{width / 2 - cup.x * shrink}px"
  style:top="{HELD.middle - 5 * heldScale - cup.height * 0.6 * shrink}px"
></div>

<style>
  .picture {
    position: absolute;
    z-index: 2;
    pointer-events: none;
  }
  .picture > :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
