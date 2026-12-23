<!-- How the season works, in a few short parts. Numbers come from the rules. -->
<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK} from '../../model/limits.ts';
  import {COUNTED_WEEKS_FOR_PLAYOFFS, REGULAR_WEEKS} from '../../model/season.ts';
  import {seasonTable} from '../../model/table.ts';
  import {COUNTING_WORDS, FORFEIT_WORDS, LATE_VOID_WORDS} from '../parts/figures.ts';
  import {PLATE_RULE} from '../parts/plate/plateWords.ts';

  const others = $derived(Math.max(1, (hub.members?.length ?? 12) - 1));
  const beaten = $derived(Math.ceil(others * 0.7));
  const seats = $derived(seasonTable(hub.standings ?? []).seats || 4);
</script>

<dl class="scoring">
  <div>
    <dt>You play everyone, every week</dt>
    <dd>
      Make more profit than someone and that’s a win over them. Beat {beaten} of {others} and your week is {beaten}-{others -
        beaten}.
    </dd>
  </div>
  <div>
    <dt>Make the week count</dt>
    <dd>
      It takes {BETS_FOR_A_COUNTED_WEEK} settled bets and {CHIPS_FOR_A_COUNTED_WEEK} chips that count. {COUNTING_WORDS} Betting
      100 to win 20 adds 20. {LATE_VOID_WORDS} A week that doesn’t count is scored as {FORFEIT_WORDS}, or worse if you
      were losing.
    </dd>
  </div>
  <div>
    <dt>{REGULAR_WEEKS} weeks, then the playoffs</dt>
    <dd>
      The top {seats} go through, with at least {COUNTED_WEEKS_FOR_PLAYOFFS} counted weeks. Level records are split by season
      profit.
    </dd>
  </div>
  <div>
    <dt>Playoffs are one against one</dt>
    <dd>
      The bigger profit that week goes on, but a week that counts beats one that doesn’t. A tie goes to the higher seed.
    </dd>
  </div>
  {#if (hub.members?.length ?? 0) >= 4}
    <div>
      <dt>Everyone else plays for the Plate</dt>
      <dd>{PLATE_RULE} The two finalists are out of it.</dd>
    </div>
  {/if}
</dl>

<style>
  .scoring {
    display: grid;
    gap: var(--space-5);
    margin: 0 0 var(--space-6);
  }
  dt {
    font: var(--font-headline);
  }
  dd {
    margin: var(--space-1) 0 0;
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
