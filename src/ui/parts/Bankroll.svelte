<!-- My chips this week, in lamps, for a screen's bar. All off until they are known. -->
<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import LampDigits from './LampDigits.svelte';

  const label = $derived(hub.chips === null ? 'Bankroll loading' : `Bankroll: ${hub.chips.toLocaleString()} chips`);
</script>

<span class="bankroll">
  <span aria-hidden="true">Bankroll</span>
  <span class="well"><LampDigits value={hub.chips} figures={4} pitch={2.6} {label} /></span>
</span>

<style>
  .bankroll {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .well {
    padding: 6px 8px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
</style>
