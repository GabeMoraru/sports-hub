<!-- A price you can bet: a button on a flap. Picked turns it canary; a new price riffles in and leaves an up or down mark
     for a while; suspended pulls a shutter over it. No `selection`: a blank flap (loading, or not offered).
     `label`: what is bet, for a screen reader ("Chiefs -3.5"); the price is added. -->
<script lang="ts">
  import {afterPaced} from '../../kit/pace.svelte.ts';
  import {popIn, popOut} from '../../kit/transitions.ts';
  import {formatPrice} from '../../model/odds.ts';
  import type {Market, Selection} from '../../model/types.ts';
  import FlapCard from './FlapCard.svelte';
  import {BLANK_FACE, faceOfSelection, pricesBetween, type FlapFace} from './flapFaces.ts';
  import Shutter from './Shutter.svelte';

  let {
    market,
    selection,
    label,
    isPicked = false,
    isDisabled = false,
    hasOwnShutter = true,
    postDelay,
    onclick,
  }: {
    market: Market | null;
    selection: Selection | null | undefined;
    label: string;
    isPicked?: boolean;
    /** shown but not bettable (offline, betting closed) */
    isDisabled?: boolean;
    /** false when a shutter over the whole market covers it (FlapPair.svelte) */
    hasOwnShutter?: boolean;
    postDelay?: number;
    onclick?: () => void;
  } = $props();

  const MOVED_MARK_MS = 9000;
  const face = $derived(market && selection ? {...faceOfSelection(market, selection), isPicked} : BLANK_FACE);
  const isSuspended = $derived(!!selection && market?.status !== 'open');

  function riffle(from: FlapFace, to: FlapFace): FlapFace[] {
    const [before, after] = [Number(from.lower), Number(to.lower)];
    if (!before || !after) return [];
    return pricesBetween(before, after).map((price) => ({...to, isPicked: from.isPicked, lower: formatPrice(price)}));
  }

  let moved = $state<'up' | 'down' | null>(null);
  let lastPrice: number | undefined;
  $effect(() => {
    const price = selection?.price;
    const before = lastPrice;
    lastPrice = price;
    if (price === undefined || before === undefined || price === before) return;
    moved = price > before ? 'up' : 'down';
    return afterPaced(MOVED_MARK_MS, () => (moved = null));
  });
</script>

<button
  class="flap"
  aria-label={selection
    ? `${label}, ${isSuspended ? 'suspended' : formatPrice(selection.price)}`
    : `${label}, no price yet`}
  aria-pressed={isPicked}
  disabled={!selection || isSuspended || (isDisabled && !isPicked)}
  {onclick}
>
  <FlapCard {face} {riffle} {postDelay} />
  {#if moved && !isSuspended}
    <svg
      class={['mark', moved, isPicked && 'onPicked', face.upper === null && 'centered']}
      viewBox="0 0 9 8"
      aria-hidden="true"
      in:popIn
      out:popOut
    >
      <path d="M4.5 0 9 8H0z" />
    </svg>
  {/if}
  {#if isSuspended && hasOwnShutter}<Shutter />{/if}
</button>

<style>
  .flap {
    position: relative;
    display: block;
    width: 100%;
    min-width: var(--tap-min);
    padding: 0;
    border: 0;
    border-radius: var(--radius-flap);
    background: none;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  .flap:active {
    transform: scale(0.965);
  }
  .mark {
    position: absolute;
    right: 6px;
    bottom: 8px;
    width: 8px;
    height: 7px;
    fill: var(--color-success);
  }
  .centered {
    bottom: 19px;
  }
  .down {
    fill: var(--color-warm);
    rotate: 180deg;
  }
  .onPicked {
    fill: var(--color-on-accent);
  }
</style>
