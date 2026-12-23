<!-- One flap, not a control: turns to `face` whenever it changes, through `riffle` on the way, and lands with one
     bounce. A blank face is a flap with nothing posted. `size`: 'price' (46 px, line over price), 'final' (54 px, one
     big figure), 'row' (as tall as its parent) or 'name' (the same for a username, set smaller before it is cut). `postDelay`: starts blank and turns to its face that many ms after it
     shows (a board being posted). Off screen, or with reduced motion, it changes without turning. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {arrive, reducedMotion} from '../../kit/motion.ts';
  import {BLANK_FACE, isSameFace, type FlapFace} from './flapFaces.ts';

  let {
    face,
    riffle = () => [],
    size = 'price',
    postDelay,
  }: {
    face: FlapFace;
    riffle?: (from: FlapFace, to: FlapFace) => FlapFace[];
    size?: 'price' | 'final' | 'row' | 'name';
    postDelay?: number;
  } = $props();

  /** a long figure steps down a size rather than lose its end: "+999,000", "1,000,000" */
  const LONG_NAME = 10;
  const fitOf = ({upper, lower}: FlapFace) => {
    if (size === 'name') return lower.length > LONG_NAME && 'longName';
    return upper === null && (lower.length > 7 ? 'longest' : lower.length > (size === 'final' ? 5 : 6) && 'long');
  };

  let card = $state<HTMLElement>();
  let shown = $state.raw<FlapFace>(untrack(() => (postDelay === undefined ? face : BLANK_FACE)));
  let turn = $state.raw<{from: FlapFace; to: FlapFace; isLast: boolean; delay: number; id: number} | null>(null);
  let waiting: FlapFace[] = [];
  let turnCount = 0;

  function isOnScreen() {
    const box = card?.getBoundingClientRect();
    return !!box && box.width > 0 && box.bottom > 0 && box.top < innerHeight;
  }
  function turnToNext(delay = 0) {
    const to = waiting.shift();
    if (!to) {
      turn = null;
      return;
    }
    turn = {from: shown, to, isLast: !waiting.length, delay, id: ++turnCount};
    shown = to;
  }
  function turnTo(next: FlapFace, delay = 0) {
    if (isSameFace(waiting.at(-1) ?? shown, next)) return;
    if (reducedMotion.matches || !isOnScreen()) {
      waiting = [];
      turn = null;
      shown = next;
      if (reducedMotion.matches) arrive(card?.querySelector('.face'), []);
      return;
    }
    waiting = [...riffle(shown, next), next];
    if (!turn) turnToNext(delay);
  }
  let hasShown = false;
  $effect(() => {
    const next = face;
    untrack(() => {
      turnTo(next, hasShown ? 0 : postDelay);
      hasShown = true;
    });
  });
</script>

{#snippet printed(value: FlapFace)}
  <span
    class={['face', value.isPicked && 'picked', value.upper === null && 'single', fitOf(value)]}
    style:--letters={Math.max(2, value.lower.length)}
  >
    {#if value.upper !== null}
      <span class="upper">
        {#if value.prefix}<span class="prefix">{value.prefix}</span>{/if}{value.upper}
      </span>
    {/if}
    <span class="lower">{value.lower}</span>
  </span>
{/snippet}

<span
  class={['card', size, turn && (turn.isLast ? 'last' : 'riffling')]}
  style:--turn-delay="{turn?.delay ?? 0}ms"
  bind:this={card}
>
  {#if turn}
    {#key turn.id}
      <span class="half bottom">{@render printed(turn.from)}</span>
      <span class="half top">{@render printed(turn.to)}</span>
      <span class="half top falling">{@render printed(turn.from)}</span>
      <span class="half bottom landing" onanimationend={() => turnToNext()}>{@render printed(turn.to)}</span>
    {/key}
  {:else}
    {@render printed(shown)}
  {/if}
</span>

<style>
  .card {
    position: relative;
    display: block;
    width: 100%;
    height: calc(46 * var(--pt));
    /* figures are sized by the flap's width (cqi) once that is what limits them */
    container-type: inline-size;
    border-radius: var(--radius-flap);
    background: var(--color-seam);
    perspective: 260px;
  }
  .final {
    height: calc(54 * var(--pt));
  }
  .row,
  .name {
    height: 100%;
  }
  .face,
  .half {
    position: absolute;
    inset: 0;
    border-radius: var(--radius-flap);
    overflow: hidden;
  }
  .half {
    backface-visibility: hidden;
    will-change: transform;
  }
  .top {
    clip-path: inset(0 0 50% 0);
  }
  .bottom {
    clip-path: inset(50% 0 0 0);
  }
  /* the upper half falls to the hinge, then the next figure's lower half swings down from it */
  .card {
    --turn: 85ms;
  }
  .riffling {
    --turn: 52ms;
  }
  .falling {
    animation: fall var(--turn) var(--ease-flap) var(--turn-delay) both;
  }
  .landing {
    animation: swing var(--turn) linear calc(var(--turn-delay) + var(--turn)) both;
  }
  .last .landing {
    animation: land 170ms var(--ease-flap) calc(var(--turn-delay) + var(--turn)) both;
  }
  @keyframes fall {
    to {
      transform: rotateX(-90deg);
    }
  }
  @keyframes swing {
    from {
      transform: rotateX(90deg);
    }
  }
  @keyframes land {
    0% {
      transform: rotateX(90deg);
    }
    55% {
      transform: none;
      animation-timing-function: var(--ease-out);
    }
    76% {
      transform: rotateX(13deg);
      animation-timing-function: var(--ease-in);
    }
    100% {
      transform: none;
    }
  }
  .face {
    background: linear-gradient(var(--color-flap-top) 50%, var(--color-flap) 50%);
    color: var(--color-text);
    font-stretch: var(--width-figure);
    text-align: center;
    white-space: nowrap;
  }
  /* the hinge crosses the whole flap only where its halves hold two figures; a single figure shows just its pins */
  .face::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background:
      linear-gradient(var(--color-hinge), var(--color-hinge)) 0 50% / 100% 1px no-repeat,
      linear-gradient(var(--color-flap-edge), transparent 2px);
  }
  .single::after {
    background:
      linear-gradient(var(--color-hinge), var(--color-hinge)) 0 50% / 7px 1px no-repeat,
      linear-gradient(var(--color-hinge), var(--color-hinge)) 100% 50% / 7px 1px no-repeat,
      linear-gradient(var(--color-flap-edge), transparent 2px);
  }
  .upper,
  .lower {
    position: absolute;
    inset-inline: 0;
  }
  .upper {
    top: calc(5 * var(--pt));
    font: var(--font-flap-line);
    font-size: min(1.0625em, 27cqi);
    font-stretch: var(--width-figure);
  }
  .prefix {
    margin-right: 3px;
    font: var(--font-flap-price);
    font-size: 0.82em;
    font-stretch: var(--width-figure);
    color: var(--color-text-muted);
  }
  .lower {
    bottom: calc(6 * var(--pt));
    font: var(--font-flap-price);
    font-size: min(0.875em, 24cqi);
    font-stretch: var(--width-figure);
    color: var(--color-text-muted);
  }
  .single .lower {
    inset-block: 0;
    display: grid;
    place-items: center;
    font: var(--font-flap-line);
    font-size: min(1.0625em, 130cqi / var(--letters));
    font-stretch: var(--width-figure);
    color: inherit;
  }
  .final .single .lower {
    font: var(--font-flap-final);
    font-size: min(2.125em, 150cqi / var(--letters));
    font-stretch: var(--width-figure);
  }
  .name .single .lower {
    font: var(--font-flap-final);
    font-size: min(var(--most-name-size, 1.375em), 155cqi / var(--letters));
    font-stretch: var(--width-condensed);
  }
  .name .longName .lower {
    font-size: min(var(--most-name-size, 1.375em), 190cqi / var(--letters));
    font-stretch: var(--width-tight);
  }
  .long.single .lower {
    font: var(--font-flap-price);
    font-size: min(0.875em, 21cqi);
    font-stretch: var(--width-figure);
  }
  .longest.single .lower {
    font: var(--font-flap-price);
    font-size: min(0.875em, 21cqi);
    font-stretch: var(--width-tight);
  }
  .final .long.single .lower {
    font: var(--font-title);
    font-size: min(1.375em, 25cqi);
    font-stretch: var(--width-condensed);
  }
  .final .longest.single .lower {
    font: var(--font-flap-line);
    font-size: min(1.0625em, 21cqi);
    font-stretch: var(--width-tight);
  }
  .picked {
    background: linear-gradient(var(--color-flap-picked-top) 50%, var(--color-flap-picked) 50%);
    color: var(--color-on-accent);
  }
  .picked .prefix,
  .picked .lower {
    color: var(--color-paper-ink-soft);
  }
  .picked.single .lower {
    color: inherit;
  }
</style>
