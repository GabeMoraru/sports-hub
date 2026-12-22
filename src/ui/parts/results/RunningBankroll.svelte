<!-- My bankroll on the results screen: dark at first, as on every screen while results wait, then lit with what I had, and
     climbing with each one that pays. `chips` null: none of these results are this week's. -->
<script lang="ts">
  import {cubicOut} from 'svelte/easing';
  import {Tween} from 'svelte/motion';
  import {reducedMotion} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import LampDigits from '../LampDigits.svelte';

  let {chips, climbMs}: {chips: number; climbMs: number} = $props();

  const LIGHTS_UP_MS = 420;
  let isLit = $state(reducedMotion.matches);
  $effect(() => afterPaced(LIGHTS_UP_MS, () => (isLit = true)));

  // svelte-ignore state_referenced_locally
  const shown = new Tween(chips, {easing: cubicOut});
  $effect(() => void shown.set(chips, {duration: reducedMotion.matches ? 0 : climbMs}));
  const figures = $derived(Math.max(4, String(chips).length));
</script>

<span class="bankroll">
  <span class="word" aria-hidden="true">Bankroll</span>
  <span class="well">
    <LampDigits
      value={isLit ? Math.round(shown.current) : null}
      {figures}
      pitch={2.6}
      label="Bankroll: {chips.toLocaleString('en-US')} chips"
    />
  </span>
</span>

<style>
  .bankroll {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font: var(--font-caption);
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .well {
    padding: 6px 8px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  @container resultsBar (max-width: 21em) {
    .word {
      display: none;
    }
  }
</style>
