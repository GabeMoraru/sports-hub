<!-- A shutter pulled down over what is not on offer: suspended. It fills its parent (which needs position: relative).
     `word`: says so in text, where there is room; the lock alone otherwise. -->
<script lang="ts">
  import {reducedMotion, REDUCED_FADE_MS, DURATION} from '../../kit/motion.ts';
  import {cubicIn, cubicOut} from 'svelte/easing';
  import {fade, type TransitionConfig} from 'svelte/transition';
  import Icon from './Icon.svelte';

  let {word}: {word?: string} = $props();

  const pull = (node: Element, _: undefined, {direction}: {direction: 'in' | 'out' | 'both'}): TransitionConfig =>
    reducedMotion.matches
      ? fade(node, {duration: REDUCED_FADE_MS})
      : {
          duration: DURATION.base,
          easing: direction === 'out' ? cubicIn : cubicOut,
          css: (t) => `clip-path: inset(0 0 ${(1 - t) * 100}% 0 round 5px)`,
        };
</script>

<span class="shutter" in:pull out:pull>
  <span class="plate">
    <Icon name="lock" />
    {#if word}{word}{/if}
  </span>
</span>

<style>
  .shutter {
    container-type: inline-size;
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    border-radius: var(--radius-flap);
    /* slats */
    background: repeating-linear-gradient(var(--color-line) 0 1px, transparent 1px 12px), var(--color-shutter);
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    color: var(--color-text-muted);
  }
  /* across the slats, so none runs through the word */
  .plate {
    flex: 1;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding-block: 6px;
    background: var(--color-shutter);
    /* large text: the word stays on its own flap */
    font-size: min(1em, 20cqi);
    text-align: center;
  }
  .shutter :global(svg) {
    width: 18px;
    height: 18px;
  }
</style>
