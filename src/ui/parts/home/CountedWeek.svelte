<!-- What the week still needs to count, as two rows of lamps with their exact numbers: settled bets, and the chips on
     them. Both have to be full. -->
<script lang="ts">
  import type {MyWeek} from '../../../app/homeWeek.ts';
  import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK} from '../../../model/limits.ts';
  import Icon from '../Icon.svelte';

  let {week}: {week: MyWeek} = $props();

  const CHIPS_PER_LAMP = 50;
  const rows = $derived([
    {
      id: 'bets',
      name: 'Settled bets',
      done: week.settledBets,
      needed: BETS_FOR_A_COUNTED_WEEK,
      lamps: BETS_FOR_A_COUNTED_WEEK,
      lit: week.settledBets,
    },
    {
      id: 'chips',
      name: 'Chips on them',
      done: week.settledChips,
      needed: CHIPS_FOR_A_COUNTED_WEEK,
      lamps: CHIPS_FOR_A_COUNTED_WEEK / CHIPS_PER_LAMP,
      lit: Math.floor(week.settledChips / CHIPS_PER_LAMP),
    },
  ]);
</script>

{#if week.isCounted}
  <p class="counted">
    <Icon name="check" />Your week counts: {week.settledBets} settled bets, {week.settledChips} chips on them.
  </p>
{:else}
  <div class="counting">
    <p>To count, this week needs both:</p>
    {#each rows as { id, name, done, needed, lamps, lit } (id)}
      <div class="condition">
        <span class="name">{name}</span>
        <span class="lamps" aria-hidden="true">
          {#each {length: lamps}, place (place)}<i class={[place < lit && 'lit']}></i>{/each}
        </span>
        <span class="numbers"><strong>{done}</strong> of {needed}</span>
      </div>
    {/each}
  </div>
{/if}

<style>
  .counting,
  .counted {
    margin-top: var(--space-4);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .counted {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .counted :global(svg) {
    width: 18px;
    height: 18px;
    color: var(--color-success);
  }
  .condition {
    display: grid;
    grid-template-columns: 104px 1fr auto;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .name {
    color: var(--color-text);
  }
  .lamps {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }
  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--color-lamp-off);
    box-shadow: var(--shadow-recess);
    transition: background-color var(--duration-slow) var(--ease-out);
  }
  .lit {
    background: var(--color-lamp);
  }
  .numbers {
    text-align: right;
  }
  strong {
    font-weight: 700;
    color: var(--color-text);
  }
</style>
