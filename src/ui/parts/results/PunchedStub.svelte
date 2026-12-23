<!-- Same ticket: the stub that comes out under a winning ticket others were on, their names punched through it one letter
     after another. A picture only: the line under it says the same in words. -->
<script lang="ts">
  import {cubicOut} from 'svelte/easing';
  import type {TransitionConfig} from 'svelte/transition';
  import {reducedMotion} from '../../../kit/motion.ts';
  import Paper from '../Paper.svelte';
  import {lettersFor, namesThatFit, PUNCH_ROWS, punchedLetters} from './punchedNames.ts';

  let {names, isStill}: {names: readonly string[]; isStill: boolean} = $props();

  const PITCH = 2;
  const PADDING = 18;
  let width = $state(0);
  const punched = $derived(punchedLetters(namesThatFit(names, lettersFor(width - PADDING * 2, PITCH))));
  const isAnimated = $derived(!isStill && !reducedMotion.matches);

  /** pushed out from under the ticket, once the stamp has landed */
  const comeOut = (_node: Element): TransitionConfig =>
    isStill || reducedMotion.matches
      ? {duration: 0}
      : {
          duration: 260,
          delay: 240,
          easing: cubicOut,
          css: (_, left) => `clip-path:inset(${left * 100}% 0 0);translate:0 ${-left * 100}%`,
        };
</script>

<div class="stub" aria-hidden="true" bind:clientWidth={width} in:comeOut|global>
  <Paper edges="top" />
  <svg
    class={[isAnimated && 'punching']}
    viewBox="0 0 {punched.columns} {PUNCH_ROWS}"
    width={punched.columns * PITCH}
    height={PUNCH_ROWS * PITCH}
  >
    {#each punched.paths as path, index (index)}<path d={path} style:--at={index} />{/each}
  </svg>
</div>

<style>
  .stub {
    position: relative;
    display: grid;
    place-items: center;
    height: 32px;
    padding-top: 4px;
  }
  svg {
    position: relative;
  }
  path {
    fill: none;
    stroke: var(--color-background);
    stroke-width: 1.65;
    stroke-linecap: round;
  }
  .punching path {
    animation: punch 90ms var(--ease-flap) calc(520ms + var(--at) * 22ms) backwards;
  }
  @keyframes punch {
    from {
      opacity: 0;
    }
  }
</style>
