<!-- Seconds left until `endsAt`, as a line that runs out and a number. `label`: what is being waited for; `overLabel`:
     what it says once the time is up and the answer is still on its way. -->
<script lang="ts">
  import {serverNow} from '../../../app/clock.svelte.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';

  let {
    endsAt,
    lasts,
    label,
    overLabel,
  }: {endsAt: number; /** the whole wait, in ms */ lasts: number; label: string; overLabel: string} = $props();

  const TICK_MS = 1000;
  let now = $state(serverNow());
  $effect(() => {
    return now < endsAt ? afterPaced(TICK_MS, () => (now = serverNow())) : undefined;
  });
  const secondsLeft = $derived(Math.max(0, Math.ceil((endsAt - now) / 1000)));
  const share = $derived(Math.min(1, Math.max(0, (endsAt - now) / lasts)));
</script>

<div class="hold" role="timer" aria-label={secondsLeft ? `${label}, ${secondsLeft} seconds` : overLabel}>
  <span class="words">
    <span>{secondsLeft ? label : overLabel}</span>
    {#if secondsLeft}<strong>0:{String(secondsLeft).padStart(2, '0')}</strong>{/if}
  </span>
  <span class="line"><i style:transform="scaleX({share})"></i></span>
</div>

<style>
  .hold {
    display: grid;
    gap: 7px;
    padding-block: 10px;
  }
  .words {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    font: var(--font-caption);
    color: var(--color-text);
  }
  strong {
    font: var(--font-team);
    font-stretch: var(--width-figure);
  }
  .line {
    height: 6px;
    background: var(--color-flap);
  }
  i {
    display: block;
    height: 100%;
    background: var(--color-text);
    transform-origin: 0 50%;
    transition: transform 1s linear;
  }
  @media (prefers-reduced-motion: reduce) {
    i {
      transition: none;
    }
  }
</style>
