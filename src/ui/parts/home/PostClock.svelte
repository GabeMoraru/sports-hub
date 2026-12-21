<!-- The week's clock, on flaps that turn as it runs down: how long until betting closes, or until results are final. -->
<script lang="ts">
  import type {Week} from '../../../model/types.ts';
  import FlapCard from '../FlapCard.svelte';
  import {dayAndTime, timeLeft} from './times.ts';

  let {week, now}: {week: Week; now: number} = $props();

  const isOpen = $derived(week.status === 'open');
  const target = $derived(isOpen ? week.bettingClosesAt : week.finalizesAt);
  const parts = $derived(week.status === 'final' ? [] : timeLeft(target, now));
  const headline = $derived(
    week.status === 'final' ? 'Results are final' : isOpen ? 'Betting closes in' : 'Betting is closed. Final in',
  );
</script>

<div class="clock">
  <div class="words">
    <h2>{week.stage === 'playoffs' ? 'Playoffs, week' : 'Week'} {week.number}</h2>
    <p>{parts.length ? headline : week.status === 'final' ? headline : 'Closing now'}</p>
  </div>
  {#if parts.length}
    <div
      class="flaps"
      role="img"
      aria-label="{parts.map(({number, unit}) => `${number} ${unit}`).join(' ')}, {dayAndTime(target)}"
    >
      {#each parts as { number, unit }, index (index)}
        <span class="flap"><FlapCard face={{upper: String(number), lower: unit}} /></span>
      {/each}
    </div>
  {/if}
</div>

<style>
  .clock {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 46px;
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
  }
  p {
    margin-top: 2px;
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .flaps {
    display: flex;
    flex: none;
    gap: var(--space-1);
  }
  .flap {
    width: 54px;
  }
</style>
