<!-- Profit by week: a bar up or down from the even line, its number at its end. A week that did not count is hollow; one
     still being played says so; one with results to see first is a blank flap; one not played yet, or not known, is only its place.
     `openable`: the weeks that open when tapped, by number. -->
<script lang="ts">
  import type {SeasonWeek} from '../../../model/honours.ts';
  import {signed} from '../figures.ts';

  let {
    weeks,
    openable = [],
    onopen,
  }: {weeks: SeasonWeek[]; openable?: readonly number[]; onopen?: (number: number) => void} = $props();

  const PLOT_HEIGHT = 108;
  const SHORTEST = 3;
  const best = $derived(Math.max(0, ...weeks.map((week) => week.profit ?? 0)));
  const worst = $derived(Math.max(0, ...weeks.map((week) => -(week.profit ?? 0))));
  const perChip = $derived(PLOT_HEIGHT / Math.max(100, best + worst));
  const above = $derived(Math.max(best * perChip, SHORTEST));
  const below = $derived(Math.max(worst * perChip, SHORTEST));
  const hasUncounted = $derived(weeks.some((week) => week.when === 'past' && week.settledBets > 0 && !week.isCounted));
  const heightOf = (profit: number) => Math.max(SHORTEST, Math.abs(profit) * perChip);

  function spoken({number, when, profit, isHeld, isCounted, settledBets}: SeasonWeek): string {
    if (when === 'ahead') return `Week ${number}: not played yet`;
    if (isHeld) return `Week ${number}: shows after your results`;
    if (profit === null) return `Week ${number}: ${when === 'now' ? 'still going' : 'not known'}`;
    if (when === 'past' && !settledBets) return `Week ${number}: no bets`;
    const note = when === 'now' ? ', still going' : isCounted ? '' : ', did not count';
    return `Week ${number}: ${signed(profit)} chips${note}`;
  }
</script>

<ol class="weeks" style:--above="{above}px" style:--below="{below}px">
  {#each weeks as week (week.number)}
    {const {profit, when} = $derived(week)}
    {const isOpenable = $derived(openable.includes(week.number))}
    {const isPlayed = $derived(week.settledBets > 0 || when === 'now')}
    <li>
      <span class="srOnly">{spoken(week)}</span>
      <span class="plot" aria-hidden="true">
        {#if week.isHeld}
          <span class="faceDown"></span>
        {:else if profit !== null && isPlayed}
          <span
            class={['bar', profit < 0 ? 'down' : 'up', !week.isCounted && 'hollow']}
            style:height="{heightOf(profit)}px"
          ></span>
          <span
            class="number"
            style:bottom={profit < 0 ? null : `calc(var(--below) + 20px + ${heightOf(profit) + 4}px)`}
            style:top={profit < 0 ? `calc(var(--above) + 20px + ${heightOf(profit) + 4}px)` : null}
          >
            {signed(profit)}
          </span>
        {/if}
      </span>
      <span class={['name', when === 'now' && 'now', isOpenable && 'opens']} aria-hidden="true">
        {when === 'now' ? 'Now' : week.number}
      </span>
      {#if isOpenable}
        <button aria-label="Week {week.number} recap" onclick={() => onopen?.(week.number)}></button>
      {/if}
    </li>
  {/each}
</ol>
{#if hasUncounted}<p class="key"><i></i>Too few bets or chips to count</p>{/if}

<style>
  .weeks {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    /* into the gutter, so that a week is wide enough to tap on the narrowest phone */
    margin: 0 calc(var(--space-3) * -1);
    padding: 0;
    list-style: none;
    text-align: center;
  }
  li {
    position: relative;
  }
  button {
    position: absolute;
    inset: 0 0 -8px;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--radius-flap);
    background: none;
  }
  button:active {
    background: var(--color-flap-edge);
  }
  .plot {
    position: relative;
    display: block;
    height: calc(var(--above) + var(--below) + 40px);
    /* the even line */
    background: linear-gradient(var(--color-text-faint), var(--color-text-faint)) 0 calc(var(--above) + 20px) / 100% 1px
      no-repeat;
  }
  .bar {
    position: absolute;
    left: 50%;
    width: 22px;
    margin-left: -11px;
    --tone: var(--color-success);
    background: var(--tone);
  }
  .faceDown {
    position: absolute;
    left: 50%;
    top: calc(var(--above) + 5px);
    width: 26px;
    height: 30px;
    margin-left: -13px;
    border-radius: var(--radius-flap);
    background: linear-gradient(var(--color-flap-top) 50%, var(--color-flap) 50%);
    box-shadow: var(--shadow-recess);
  }
  .up {
    bottom: calc(var(--below) + 20px);
    border-radius: var(--radius-flap) var(--radius-flap) 0 0;
  }
  .down {
    top: calc(var(--above) + 20px);
    border-radius: 0 0 var(--radius-flap) var(--radius-flap);
    --tone: var(--color-warm);
  }
  .hollow {
    background: none;
    box-shadow: inset 0 0 0 2px var(--tone);
  }
  .number {
    position: absolute;
    inset-inline: -4px;
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    line-height: 1;
    color: var(--color-text);
  }
  .name {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  /* a flap of its own: there is a week behind it */
  .opens {
    display: inline-block;
    min-width: 24px;
    padding: 3px 5px;
    border-radius: var(--radius-flap);
    background: linear-gradient(var(--color-flap-top) 50%, var(--color-flap) 50%);
    color: var(--color-text);
  }
  .now {
    font-weight: 750;
    color: var(--color-text);
  }
  .key {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .key i {
    width: 11px;
    height: 11px;
    box-shadow: inset 0 0 0 2px var(--color-text-muted);
  }
</style>
