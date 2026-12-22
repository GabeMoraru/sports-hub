<!-- What the week still needs to count, and what it is worth if it doesn't: settled bets and the chips that count, both full
     or neither helps. One line once it counts, or once it no longer can. Only Home says it. -->
<script lang="ts">
  import type {MyWeek} from '../../../app/mySeason.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK} from '../../../model/limits.ts';
  import {COUNTING_WORDS, FORFEIT_WORDS} from '../figures.ts';
  import Icon from '../Icon.svelte';
  import LampCounts from '../LampCounts.svelte';

  /** `isForPlate`: out of the bracket, where a week is scored as in the season */
  let {week, isPlayoffs, isForPlate = false}: {week: MyWeek; isPlayoffs: boolean; isForPlate?: boolean} = $props();

  const CHIPS_PER_LAMP = 100;
  const number = (value: number) => value.toLocaleString('en-US');
  const conditions = $derived([
    {
      name: 'Settled bets',
      lit: week.settledBets,
      lamps: BETS_FOR_A_COUNTED_WEEK,
      done: number(week.settledBets),
      rest: `of ${BETS_FOR_A_COUNTED_WEEK}`,
    },
    {
      name: 'Chips that count',
      lit: Math.floor(week.countingChips / CHIPS_PER_LAMP),
      lamps: CHIPS_FOR_A_COUNTED_WEEK / CHIPS_PER_LAMP,
      done: number(week.countingChips),
      rest: `of ${CHIPS_FOR_A_COUNTED_WEEK}`,
    },
  ]);
  const worth = $derived.by(() => {
    if (isPlayoffs && !isForPlate) return 'loses to one that counts, whatever the profit';
    const forfeit = `is scored as ${FORFEIT_WORDS}`;
    return week.settledBets ? forfeit + ', or worse if your profit earned less' : forfeit;
  });
</script>

<div class="countedWeek">
  {#if week.isCounted}
    <p class="counted">
      <Icon name="check" />Your week counts: {week.settledBets} settled bets and {number(week.countingChips)} chips that count.
    </p>
  {:else if !week.canCount}
    <p><strong>This week won’t count.</strong> It {worth}.</p>
  {:else}
    <div out:fold>
      <p>To count {isForPlate ? 'for the Plate' : 'in the season'}, this week needs both:</p>
      <LampCounts rows={conditions} />
      <p class="otherwise">{COUNTING_WORDS} A week that doesn’t count {worth}.</p>
    </div>
  {/if}
</div>

<style>
  .countedWeek {
    margin-top: var(--space-4);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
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
  .otherwise {
    margin-top: var(--space-2);
    font: var(--font-caption);
  }
  strong {
    font-weight: 650;
    color: var(--color-text);
  }
</style>
