<!-- One leg and how it is doing right now. `isAlone`: a single, whose pick stands on the paper above: only the game, its
     score in lamps while it runs (a prop: the player's number), and the gauge. Otherwise a parlay's leg: a mark, the pick, the game, the words. -->
<script lang="ts">
  import {gameById, statsOf} from '../../../app/hub.svelte.ts';
  import {formatPrice} from '../../../model/odds.ts';
  import {pickInWords} from '../../../model/betWords.ts';
  import {legProgress, type LegState} from '../../../model/progress.ts';
  import {propProgress} from '../../../model/propProgress.ts';
  import type {BetLeg} from '../../../model/types.ts';
  import Icon from '../Icon.svelte';
  import type {IconName} from '../icons.ts';
  import LampDigits from '../LampDigits.svelte';
  import PropCount from '../PropCount.svelte';
  import StatusFlap from '../StatusFlap.svelte';
  import TeamShield from '../TeamShield.svelte';
  import LegGauge from './LegGauge.svelte';
  import {gameWords, gaugeOf, progressWords} from './progressWords.ts';

  let {
    leg,
    isAlone = false,
    withPrice = false,
    isMineOpen = false,
    whose = '',
  }: {
    leg: BetLeg;
    isAlone?: boolean;
    withPrice?: boolean;
    /** on my open ticket: while its game runs, how it stands is on a flap */
    isMineOpen?: boolean;
    /** on a group parlay: "moose’s pick" */
    whose?: string;
  } = $props();

  const game = $derived(gameById(leg.gameId));
  const progress = $derived(legProgress(leg, game, statsOf(leg)));
  const prop = $derived(propProgress(leg, statsOf(leg)));
  const said = $derived(progressWords(leg, progress, prop));
  const isRunning = $derived(leg.result === 'open' && game?.state === 'live');
  const gauge = $derived(isRunning ? gaugeOf(leg, progress) : null);
  const MARKS: Partial<Record<LegState, IconName>> = {won: 'check', lost: 'close', push: 'minus', void: 'minus'};
  const mark = $derived(MARKS[progress.state]);
</script>

<div class={['leg', isAlone && 'alone']}>
  {#if !isAlone}
    <span class={['mark', said.tone, !mark && 'open', isRunning && 'running']}>
      {#if mark}<Icon name={mark} />{/if}
    </span>
  {/if}
  <div class="about">
    {#if !isAlone}
      <span class="pick">
        <span>{leg.label}</span>{#if withPrice}<span class="price">{formatPrice(leg.price)}</span>{/if}
      </span>
    {/if}
    {#if withPrice && leg.result === 'open'}<span class="needs">{pickInWords(leg)}</span>{/if}
    {#if isAlone && isRunning && game && !prop}
      <span class="score">
        {#each ['away', 'home'] as const as side (side)}
          {const points = $derived(side === 'home' ? game.homeScore : game.awayScore)}
          <span class="team">
            <TeamShield team={game[side]} size={26} />
            <LampDigits value={points} figures={2} label="{game[side].name} {points ?? 'no score'}" />
          </span>
        {/each}
        <span class="clock"><i></i><span class="srOnly">Live, </span>{game.clockLabel}</span>
      </span>
    {:else}
      <span class="game">{gameWords(leg, game)}{whose && `, ${whose}`}</span>
    {/if}
    {#if prop}
      <span class="count"><PropCount progress={prop} look={isRunning ? 'row' : 'printed'} /></span>
    {/if}
    {#if gauge}<LegGauge {...gauge} tone={said.tone} />{/if}
    {#if isMineOpen && isRunning && progress.margin !== null}
      <StatusFlap {leg} {...said} align="end" />
    {:else if said.words}
      <span class={['words', said.tone]}>{said.words}</span>
    {/if}
  </div>
</div>

<style>
  .leg {
    display: flex;
    gap: var(--space-3);
    padding-block: 9px;
  }
  .leg + :global(.leg) {
    box-shadow: inset 0 1px 0 var(--color-line);
  }
  .about {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 3px var(--space-3);
    min-width: 0;
  }
  .pick {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    font: var(--font-team);
    line-height: 1.25;
  }
  .price {
    font-stretch: var(--width-figure);
  }
  .needs {
    grid-column: 1 / -1;
  }
  .needs,
  .game,
  .words,
  .clock {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .words {
    font-weight: 650;
    text-align: right;
    color: var(--color-text);
  }
  .words.good {
    color: var(--color-success);
  }
  .words.bad {
    color: var(--color-warm);
  }
  .score {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin-bottom: 2px;
  }
  .count {
    grid-column: 1 / -1;
    margin-block: 2px;
  }
  .team {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .clock {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-left: auto;
    font-weight: 700;
    color: var(--color-text);
  }
  .clock i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-danger);
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--color-text-muted);
    color: var(--color-background);
  }
  .mark :global(.icon) {
    width: 14px;
    height: 14px;
    stroke-width: 3;
  }
  .mark.good {
    background: var(--color-success);
  }
  .mark.bad {
    background: var(--color-warm);
  }
  /* still open: a ring, filled in the middle while its game runs */
  .mark.open {
    background: none;
    box-shadow: inset 0 0 0 2px var(--color-text-faint);
  }
  .mark.running::after {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-text);
  }
  .mark.running.good::after {
    background: var(--color-success);
  }
  .mark.running.bad::after {
    background: var(--color-warm);
  }
</style>
