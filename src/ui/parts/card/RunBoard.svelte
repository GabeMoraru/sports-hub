<!-- My run in lamps, and what stands beside it: my best, and this week. It counts along while a card is read. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {pulse} from '../../../kit/transitions.ts';
  import {reprint} from '../reprint.ts';
  import LampDigits from '../LampDigits.svelte';

  let {run, isReading}: {run: number; isReading: boolean} = $props();
  const row = $derived(hub.cardTable?.rows.find(({memberId}) => memberId === hub.memberId));
  const ofThisWeek = $derived(
    row && row.right + row.wrong && hub.cardTable?.weekId === hub.week?.id
      ? `, ${row.right} of ${row.right + row.wrong} this week`
      : '',
  );
  const best = $derived(Math.max(row?.bestRun ?? 0, run));
</script>

<div class="board">
  <span class="well" {@attach pulse(run)}>
    <LampDigits value={run} figures={2} pitch={5} label="{run} right in a row" />
  </span>
  <p>
    <strong>Right in a row</strong>
    <span {@attach reprint(isReading)}>
      {isReading ? 'Reading your card' : `Best run ${best}${ofThisWeek}`}
    </span>
  </p>
</div>

<style>
  .board {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .well {
    flex: none;
    padding: 9px 11px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  p {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: balance;
  }
  strong,
  span:not(.well) {
    display: block;
  }
  strong {
    font: var(--font-headline);
    color: var(--color-text);
  }
</style>
