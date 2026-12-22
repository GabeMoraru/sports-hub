<!-- One of the games still deciding the week: its score in lamps, its clock, and the chips riding on it. Tapped, it is the
     game the plays below are about. -->
<script lang="ts">
  import {serverNow} from '../../../app/clock.svelte.ts';
  import type {StretchGame} from '../../../app/stretch.svelte.ts';
  import {count} from '../figures.ts';
  import {spokenGame} from '../game/arenaView.ts';
  import LampDigits from '../LampDigits.svelte';
  import {reprint} from '../reprint.ts';

  let {on, isSelected, onselect}: {on: StretchGame; isSelected: boolean; onselect: () => void} = $props();

  const game = $derived(on.game);
  const clock = $derived(
    game.state === 'scheduled'
      ? new Date(game.startsAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})
      : game.clockLabel,
  );
</script>

<div class="holder">
  <button
    class={['tile', isSelected && 'selected']}
    aria-pressed={isSelected}
    aria-label="{spokenGame(game, serverNow())}. {count(on.chips, 'chip')} riding"
    onclick={onselect}
  >
    {#each ['away', 'home'] as const as side (side)}
      <span class="team">{game[side].abbreviation}</span>
      <LampDigits value={game[`${side}Score`]} label="" figures={2} />
    {/each}
    <span class="clock">{clock}</span>
    <span class="chips" {@attach reprint(on.chips)}>{on.chips.toLocaleString('en-US')} riding</span>
  </button>
</div>

<style>
  /* its em is the phone's text size, for the query below */
  .holder {
    flex: 1 0 128px;
    container-type: inline-size;
    font: var(--font-body);
  }
  .tile {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template: auto auto / auto auto minmax(0, 1fr);
    grid-auto-flow: row;
    align-items: center;
    gap: 5px var(--space-2);
    min-height: 58px;
    padding: 7px var(--space-3);
    border: 0;
    border-radius: var(--radius-medium);
    background: color-mix(in srgb, var(--color-flap) 88%, transparent);
    box-shadow: inset 0 0 0 1px var(--color-line);
    text-align: left;
    transition: box-shadow var(--duration-fast) var(--ease-out);
  }
  .tile.selected {
    box-shadow: inset 0 0 0 2px var(--color-text-muted);
  }
  .tile:active {
    background: var(--color-surface-pressed);
  }
  .team {
    grid-column: 1;
    font: var(--font-team);
    font-stretch: var(--width-condensed);
  }
  .clock,
  .chips {
    grid-column: 3;
    justify-self: end;
    font: var(--font-caption);
    font-stretch: var(--width-condensed);
    white-space: nowrap;
  }
  .clock {
    grid-row: 1;
  }
  .chips {
    grid-row: 2;
    color: var(--color-text-muted);
  }
  /* a narrow phone or large text: the clock goes under the score, the chips are only spoken */
  @container (max-width: 10.3em) {
    .clock {
      grid-area: 3 / 1 / auto / -1;
      justify-self: start;
    }
    .chips {
      display: none;
    }
  }
</style>
