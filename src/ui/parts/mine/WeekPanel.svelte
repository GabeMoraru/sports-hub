<!-- My week on one board: what the settled bets have made (in lamps), what is still in play, and
     what is left to use on it: boosts, the boosted game's own, and the All In. -->
<script lang="ts">
  import {boostedGame, myWeek} from '../../../app/mySeason.ts';
  import {ALL_INS_PER_WEEK, BOOSTS_PER_WEEK} from '../../../model/limits.ts';
  import LampCounts, {type CountRow} from '../LampCounts.svelte';
  import LampDigits from '../LampDigits.svelte';
  import {signed} from '../figures.ts';

  const week = $derived(myWeek());
  const chips = (count: number) => count.toLocaleString('en-US');
  const usedOrNot = (left: number) => (left ? 'Not used' : 'Used');
  const left = $derived.by((): CountRow[] => {
    if (!week) return [];
    const {boostsLeft, isGameBoostLeft, allInsLeft} = week;
    const extraBoost = Number(isGameBoostLeft);
    return [
      {
        name: 'Boosts left',
        lit: boostsLeft,
        lamps: BOOSTS_PER_WEEK,
        done: String(boostsLeft),
        rest: `of ${BOOSTS_PER_WEEK}`,
      },
      ...(boostedGame() ? [{name: 'Boosted game', lit: extraBoost, lamps: 1, done: usedOrNot(extraBoost)}] : []),
      {name: 'All In', lit: allInsLeft, lamps: ALL_INS_PER_WEEK, done: usedOrNot(allInsLeft)},
    ];
  });
</script>

<section class="week" aria-label="My week">
  <div class="money">
    <div class="well">
      <LampDigits
        value={week && week.profit}
        figures={5}
        pitch={4}
        withPlus
        label={!week
          ? 'This week’s profit loading'
          : week.profit === null
            ? 'This week’s profit shows after your results'
            : `${signed(week.profit)} chips this week`}
      />
    </div>
    <p>
      <strong>{week?.isHeld ? 'Shows after your results' : 'Settled this week'}</strong>
      {#if week?.openBets}
        {chips(week.chipsInPlay)} more in play on {week.openBets}
        {week.openBets === 1 ? 'bet' : 'bets'}
      {:else if week}
        Nothing in play
      {/if}
    </p>
  </div>
  {#if week?.isOut}
    <p class="note">You’re out of chips for this week. A fresh 1,000 arrives Tuesday.</p>
  {/if}
  {#if week}<div class="left"><LampCounts rows={left} /></div>{/if}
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
  .left {
    margin-top: var(--space-4);
  }
  .note {
    margin-top: var(--space-3);
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
