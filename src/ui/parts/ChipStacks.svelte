<!-- A number of chips as stacks of 100, 25 and 5, seen from the side. A drawing, not a count: write the exact number
     beside it. `mostPerStack`: a taller stack is drawn that tall and no more. -->
<script lang="ts">
  import {chipStacksFor} from './chipStacks.ts';

  let {chips, mostPerStack = 10}: {chips: number; mostPerStack?: number} = $props();
  const stacks = $derived(chipStacksFor(chips).stacks);
</script>

<span class="stacks" aria-hidden="true">
  {#each stacks as { value, count } (value)}
    <span class="stack">
      {#each {length: Math.min(count, mostPerStack)}, place (place)}<i class="chip worth{value}"></i>{/each}
    </span>
  {/each}
</span>

<style>
  .stacks {
    display: flex;
    align-items: flex-end;
    gap: 5px;
  }
  .stack {
    display: flex;
    flex-direction: column-reverse;
    gap: 1px;
  }
  /* the edge of a chip: its color, with four lighter inlays as they show from the side */
  .chip {
    width: 34px;
    height: 6px;
    border-radius: var(--radius-flap);
    background: linear-gradient(
      90deg,
      transparent 12%,
      var(--inlay) 12% 24%,
      transparent 24% 44%,
      var(--inlay) 44% 58%,
      transparent 58% 78%,
      var(--inlay) 78% 88%,
      transparent 88%
    );
    background-color: var(--body);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.28);
  }
  .worth100 {
    --body: var(--color-chip-100);
    --inlay: var(--color-accent);
  }
  .worth25 {
    --body: var(--color-chip-25);
    --inlay: var(--color-chip-5);
  }
  .worth5 {
    --body: var(--color-chip-5);
    --inlay: var(--color-chip-25);
  }
</style>
