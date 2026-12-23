<!-- What is missing for the week to count, in one sentence, over how much of both there is: settled bets, and the chips that
     count. One line once it counts, or once it no longer can. A tap opens the rule (ScoringSheet.svelte). -->
<script lang="ts">
  import type {MyWeek} from '../../../app/mySeason.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK} from '../../../model/limits.ts';
  import {openScoring} from '../../sheets/index.ts';
  import {count} from '../figures.ts';
  import Icon from '../Icon.svelte';
  import LampCounts from '../LampCounts.svelte';

  /** `isForPlate`: out of the bracket, where a week counts for the Plate */
  let {week, isForPlate = false}: {week: MyWeek; isForPlate?: boolean} = $props();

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
  const forPlate = $derived(isForPlate ? ' for the Plate' : '');
  const sentence = $derived.by(() => {
    if (week.isCounted)
      return `This week counts${forPlate}: ${week.settledBets} settled bets, ${number(week.countingChips)} chips.`;
    if (!week.canCount) return 'This week won’t count.';
    if (week.willCount) return `Once your open bets are settled, this week counts${forPlate}.`;
    const bets = BETS_FOR_A_COUNTED_WEEK - week.settledBets;
    const chips = CHIPS_FOR_A_COUNTED_WEEK - week.countingChips;
    const missing = [bets > 0 && count(bets, 'more settled bet'), chips > 0 && count(chips, 'more chip')];
    return `${missing.filter(Boolean).join(' and ')}, and this week counts${forPlate}.`;
  });
</script>

<div class="countedWeek">
  <button onclick={openScoring}>
    {#if week.isCounted}<Icon name="check" />{/if}<span>{sentence}</span>
    <span class="why"><Icon name="help" /><span class="srOnly">How a week counts</span></span>
  </button>
  {#if !week.isCounted && week.canCount}
    <div out:fold><LampCounts rows={conditions} /></div>
  {/if}
</div>

<style>
  .countedWeek {
    margin-top: var(--space-4);
  }
  button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-callout);
    color: var(--color-text);
    text-align: left;
    text-wrap: pretty;
    transition: color var(--duration-fast) var(--ease-out);
  }
  button:active {
    color: var(--color-text-muted);
  }
  button > :global(svg) {
    flex: none;
    width: 18px;
    height: 18px;
    color: var(--color-success);
  }
  .why {
    display: grid;
    flex: none;
    margin-left: auto;
    color: var(--color-text-muted);
  }
  .why :global(svg) {
    width: 20px;
    height: 20px;
  }
</style>
