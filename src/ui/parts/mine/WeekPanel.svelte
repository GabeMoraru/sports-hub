<!-- My week on one board: what the settled bets have made (in lamps), what is still in play, and four counts: bets and
     chips toward a counted week, boosts and the All In left. -->
<script lang="ts">
  import {myWeek} from '../../../app/mySeason.ts';
  import {
    ALL_INS_PER_WEEK,
    BETS_FOR_A_COUNTED_WEEK,
    BOOSTS_PER_WEEK,
    CHIPS_FOR_A_COUNTED_WEEK,
  } from '../../../model/limits.ts';
  import LampDigits from '../LampDigits.svelte';
  import BulbRow from './BulbRow.svelte';
  import {signed} from './progressWords.ts';

  const week = $derived(myWeek());
  const CHIP_BULBS = 10;
  const chips = (count: number) => count.toLocaleString('en-US');
  const counts = $derived([
    {
      name: 'Bets settled',
      lit: week?.settledBets ?? 0,
      total: BETS_FOR_A_COUNTED_WEEK,
      words: week ? `${week.settledBets} of ${BETS_FOR_A_COUNTED_WEEK}` : '',
    },
    {
      name: 'Chips on them',
      lit: Math.floor(((week?.settledChips ?? 0) / CHIPS_FOR_A_COUNTED_WEEK) * CHIP_BULBS),
      total: CHIP_BULBS,
      words: week ? `${chips(week.settledChips)} of ${CHIPS_FOR_A_COUNTED_WEEK}` : '',
    },
    {
      name: 'Boosts left',
      lit: week?.boostsLeft ?? 0,
      total: BOOSTS_PER_WEEK,
      words: week ? `${week.boostsLeft} of ${BOOSTS_PER_WEEK}` : '',
    },
    {
      name: 'All In',
      lit: week?.allInsLeft ?? 0,
      total: ALL_INS_PER_WEEK,
      words: week ? (week.allInsLeft ? 'Not used' : 'Used') : '',
    },
  ]);
</script>

<section class="week" aria-label="My week">
  <div class="money">
    <div class="well">
      <LampDigits
        value={week && week.profit}
        figures={5}
        pitch={4}
        withPlus
        label={week ? `${signed(week.profit)} chips this week` : 'This week’s profit loading'}
      />
    </div>
    <p>
      <strong>Settled this week</strong>
      {#if week?.openBets}
        {chips(week.chipsInPlay)} more in play on {week.openBets}
        {week.openBets === 1 ? 'bet' : 'bets'}
      {:else if week}
        Nothing in play
      {/if}
    </p>
  </div>
  <dl>
    {#each counts as { name, lit, total, words } (name)}
      <dt>{name}</dt>
      <dd><BulbRow {lit} {total} /><span class="words">{words}</span></dd>
    {/each}
  </dl>
  {#if week?.isOut}
    <p class="note">You’re out of chips for this week. A fresh 1,000 arrives Tuesday.</p>
  {:else if week}
    <p class="note">
      {week.isCounted
        ? 'This week counts in the standings.'
        : `A week counts in the standings with ${BETS_FOR_A_COUNTED_WEEK} settled bets and ${CHIPS_FOR_A_COUNTED_WEEK} chips on them.`}
    </p>
  {/if}
</section>

<style>
  .week {
    margin-bottom: var(--space-4);
  }
  .money {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .well {
    padding: 10px 11px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  .money p {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: balance;
  }
  strong {
    display: block;
    font: var(--font-headline);
    color: var(--color-text);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    row-gap: 7px;
    column-gap: var(--space-4);
    margin: var(--space-4) 0 var(--space-3);
    font: var(--font-caption);
  }
  dt {
    color: var(--color-text-muted);
  }
  dd {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0;
  }
  .words {
    font-weight: 650;
  }
  .note {
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
