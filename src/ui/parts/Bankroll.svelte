<!-- My chips this week, in lamps, for a screen's bar. All off until they are known, and while results wait to be seen:
     won or lost, the number would tell. Then the corner is the way to them; the bet slip always has the true amount. -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import {isMyWeekHeld, shownChips} from '../../app/unseenResults.svelte.ts';
  import LampDigits from './LampDigits.svelte';

  const isHeld = $derived(isMyWeekHeld());
  const chips = $derived(shownChips());
  const label = $derived(chips === null ? 'Bankroll loading' : `Bankroll: ${chips.toLocaleString()} chips`);
</script>

{#snippet lamps(spoken: string)}
  <span class="well"><LampDigits value={chips} figures={4} pitch={2.6} label={spoken} /></span>
{/snippet}

{#if isHeld}
  <button
    class="bankroll"
    id="bankrollResults"
    aria-label="See your results. Your bankroll shows after them."
    onclick={() => navigator.push({screen: 'result'})}
  >
    <span class="see">See results</span>
    {@render lamps('')}
  </button>
{:else}
  <span class="bankroll">
    <span class="word" aria-hidden="true">Bankroll</span>
    {@render lamps(label)}
  </span>
{/if}

<style>
  .bankroll {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-caption);
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .see {
    font-weight: 650;
    color: var(--color-text);
  }
  button:active .see {
    color: var(--color-text-muted);
  }
  /* a narrow bar (kit/ui/TopBar.svelte), or large text: the lamps say it alone, or the words do */
  @container bar (max-width: 21em) {
    .word,
    .see + .well {
      display: none;
    }
  }
  .well {
    padding: 6px 8px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
</style>
