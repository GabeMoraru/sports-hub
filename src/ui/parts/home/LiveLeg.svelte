<!-- Under a ticket: one leg's game as it stands, the score (or a prop's number) in lamps, and what the pick
     needs. -->
<script lang="ts">
  import {gameById, statsOf} from '../../../app/hub.svelte.ts';
  import {pulse} from '../../../kit/transitions.ts';
  import {propProgress, propWords} from '../../../model/propProgress.ts';
  import {legStandingNow} from '../../../model/reasons.ts';
  import type {BetLeg} from '../../../model/types.ts';
  import LampDigits from '../LampDigits.svelte';
  import PropCount from '../PropCount.svelte';

  let {leg, isNamed}: {leg: BetLeg; /** a parlay: say which leg this is */ isNamed: boolean} = $props();

  const game = $derived(gameById(leg.gameId));
  const prop = $derived(propProgress(leg, statsOf(leg)));
  const standing = $derived(prop ? propWords(leg, prop) : game && legStandingNow(leg, game));
</script>

{#if game}
  <div class="liveLeg">
    <div class="words">
      <span class="standing" {@attach pulse(standing)}>{standing ?? 'Settles on the final box score'}</span>
      <span class="clock">
        <i></i><span class="srOnly">Live, </span>{game.clockLabel}{isNamed ? `, ${leg.label}` : ''}
      </span>
    </div>
    {#if prop}
      <PropCount progress={prop} look="stacked" />
    {:else}
      <div class="score">
        {#each ['away', 'home'] as const as side (side)}
          {const score = $derived(side === 'home' ? game.homeScore : game.awayScore)}
          <span class="team">
            <span aria-hidden="true">{game[side].abbreviation}</span>
            <LampDigits value={score} figures={2} pitch={2.8} label="{game[side].name} {score ?? 'no score'}" />
          </span>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .liveLeg {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) 0 var(--space-2) 22px;
  }
  .words {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .standing {
    justify-self: start;
    font: var(--font-team);
    font-stretch: var(--width-figure);
  }
  .clock {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  i {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 5px;
    border-radius: 50%;
    background: var(--color-danger);
  }
  .score {
    display: flex;
    flex: none;
    gap: var(--space-3);
  }
  .team {
    display: grid;
    justify-items: end;
    gap: 3px;
    font: var(--font-tab);
    color: var(--color-text-muted);
  }
</style>
