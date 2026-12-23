<!-- What `timeLeft` says, a flap for each unit. -->
<script lang="ts">
  import FlapCard from '../FlapCard.svelte';
  import {dayAndTime, type ClockPart} from './times.ts';

  let {parts, until}: {parts: ClockPart[]; until: number} = $props();
</script>

<div
  class="flaps"
  role="img"
  aria-label="{parts.map(({number, unit}) => `${number} ${unit}`).join(' ')}, {dayAndTime(until)}"
>
  {#each parts as { number, unit }, index (index)}
    <span class="flap"><FlapCard face={{upper: String(number), lower: unit}} /></span>
  {/each}
</div>

<style>
  .flaps {
    display: flex;
    flex: none;
    gap: var(--space-1);
  }
  .flap {
    width: 54px;
  }
</style>
