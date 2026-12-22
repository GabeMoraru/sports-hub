<!-- Home, for someone out of the bracket: what there is still to win, and where I stand for it. `out`: how the bracket
     ended for me, in a few words. -->
<script lang="ts">
  import type {StandingRow} from '../../../app/homeWeek.ts';
  import {navigator} from '../../../app/navigation.ts';
  import StandingBoard from '../home/StandingBoard.svelte';
  import {PLATE_RULE} from './plateWords.ts';

  let {
    rows,
    out,
    isBettingOpen,
    isPosting,
  }: {rows: StandingRow[]; out: string; isBettingOpen: boolean; isPosting: boolean} = $props();
</script>

<section class="plate">
  <h2>You play for the Plate</h2>
  <p>{out ? `${out}. ` : ''}{PLATE_RULE}</p>
  <StandingBoard {rows} {isBettingOpen} {isPosting} placeOf="the Plate" />
  <div class="ways">
    <button class="button" id="seePlate" onclick={() => navigator.push({screen: 'plate'})}>Plate table</button>
    <button class="button" id="seeBracket" onclick={() => navigator.push({screen: 'bracket'})}>Bracket</button>
  </div>
</section>

<style>
  .plate {
    padding-top: var(--space-5);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
  }
  p {
    margin-top: var(--space-1);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .ways {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
  .button {
    flex: 1;
    min-height: var(--tap-min);
    padding-inline: var(--space-2);
  }
</style>
