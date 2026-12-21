<!-- What the week still needs to count, the same wherever it shows: settled bets and the chips on them, each a row of lamps
     with its exact numbers. Both have to be full; then it is one line. `extras`: more counts under them, drawn alike. -->
<script lang="ts" module>
  export interface CountRow {
    name: string;
    /** lamps on, and how many there are */
    lit: number;
    lamps: number;
    /** the exact number, in words; its first part stands out */
    done: string;
    rest?: string;
  }
</script>

<script lang="ts">
  import type {MyWeek} from '../../app/mySeason.ts';
  import {fold} from '../../kit/transitions.ts';
  import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK} from '../../model/limits.ts';
  import Icon from './Icon.svelte';

  let {week, extras = []}: {week: MyWeek; extras?: CountRow[]} = $props();

  const CHIPS_PER_LAMP = 50;
  const number = (value: number) => value.toLocaleString('en-US');
  const conditions = $derived<CountRow[]>([
    {
      name: 'Settled bets',
      lit: week.settledBets,
      lamps: BETS_FOR_A_COUNTED_WEEK,
      done: number(week.settledBets),
      rest: `of ${BETS_FOR_A_COUNTED_WEEK}`,
    },
    {
      name: 'Chips on them',
      lit: Math.floor(week.settledChips / CHIPS_PER_LAMP),
      lamps: CHIPS_FOR_A_COUNTED_WEEK / CHIPS_PER_LAMP,
      done: number(week.settledChips),
      rest: `of ${CHIPS_FOR_A_COUNTED_WEEK}`,
    },
  ]);
</script>

{#snippet board(rows: CountRow[])}
  <dl>
    {#each rows as { name, lit, lamps, done, rest } (name)}
      <dt>{name}</dt>
      <dd class="lamps" aria-hidden="true">
        {#each {length: lamps}, place (place)}<i class={[place < lit && 'lit']}></i>{/each}
      </dd>
      <dd class="numbers"><strong>{done}</strong> {rest}</dd>
    {/each}
  </dl>
{/snippet}

<div class="countedWeek">
  {#if week.isCounted}
    <p class="counted">
      <Icon name="check" />Your week counts: {week.settledBets} settled bets, {number(week.settledChips)} chips on them.
    </p>
  {:else}
    <div out:fold>
      <p>To count, this week needs both:</p>
      {@render board(conditions)}
    </div>
  {/if}
  {#if extras.length}<div class="extras">{@render board(extras)}</div>{/if}
</div>

<style>
  .countedWeek {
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
  dl {
    display: grid;
    grid-template-columns: 98px 1fr auto;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
  }
  .extras {
    margin-top: var(--space-4);
  }
  dt {
    color: var(--color-text);
  }
  dd {
    margin: 0;
  }
  .lamps {
    justify-self: start;
    display: flex;
    gap: 2px;
    padding: 4px 5px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--color-lamp-off);
    transition: background-color var(--duration-fast) linear;
  }
  .lit {
    background: var(--color-lamp);
  }
  .numbers {
    text-align: right;
    white-space: nowrap;
  }
  strong {
    font-weight: 700;
    color: var(--color-text);
  }
</style>
